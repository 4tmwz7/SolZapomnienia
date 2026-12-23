import type { RegionId } from '../types/game';

export type AmbientRole =
  | 'rybak'
  | 'emerytka'
  | 'listonosz'
  | 'ekspedientka'
  | 'kierowca'
  | 'milicjant'
  | 'pielegniarka'
  | 'technik'
  | 'wartownik'
  | 'cien'
  | 'robotnik';

export interface AmbientBarkGroup {
  roleLabel: string;
  lines: readonly string[];
}

export interface GuideDialogueOption {
  label: string;
  reply: string;
  opensShop?: boolean;
}

export interface GuideNpcDef {
  id: string;
  name: string;
  role: string;
  badge: 'SKLEP' | 'INFO' | 'TRANSPORT';
  region: RegionId;
  x: number;
  z: number;
  coatColor: number;
  accentColor: number;
  hatKind: 'beret' | 'cap' | 'fedora' | 'kerchief' | 'helmet';
  greeting: string;
  options: readonly GuideDialogueOption[];
}

export const AMBIENT_BARKS: Record<AmbientRole, AmbientBarkGroup> = {
  rybak: {
    roleLabel: 'Rybak',
    lines: [
      'Woda znowu zeszła ze dwa palce. Żyłki pachną solą tak mocno, że aż w gardle drapie.',
      'Rano w sieci nie było płoci, tylko kawałek emaliowanej miski i błoto ze starej drogi.',
      'Łódź dobrze przywiązać podwójnym węzłem. Jak śluza puści, fala zabierze ją do samych barek.',
      'Sól wżera się w dłonie i w burty. Co tydzień muszę smołować deski od nowa.',
      'Przy niskiej wodzie widać stare pale przy Mieliznie. Dziadek mówił, że tamtędy wozy jeździły po żwir.',
      'Jak mewa milczy i siedzi nisko na palu, to przed wieczorem przyjdzie mgła z doliny.',
    ],
  },
  emerytka: {
    roleLabel: 'Mieszkanka',
    lines: [
      'Za moich młodych lat nikt tu po błocie w gumofilcach nie chodził do sklepu. Teraz co krok kałuża.',
      'Sól nawet na parapecie się zbiera. Zetrę mokrą szmatą, a do obiadu znowu biało.',
      'Cukier na kartki mam jeszcze, ale herbaty gruzińskiej nie było w sklepie od wtorku.',
      'Jak radio trzeszczy na wieczór, to lepiej okiennice przymknąć i nie słuchać głupot.',
      'Chleb dziś czerstwy przywieźli z powiatu, bo PKS ugrzązł na podjeździe za mostkiem.',
      'Mój świętej pamięci mąż mówił, że rzeka zawsze swoje odbierze. Nie wierzyłam mu wtedy.',
    ],
  },
  listonosz: {
    roleLabel: 'Listonosz',
    lines: [
      'Mam w torbie awiza do domów, w których od zimy nikt nie otwiera furtki. A kwitować trzeba.',
      'Koperty wilgotne od tej mgły, pieczątka rozmazuje się zanim zdążę przejść przez rynek.',
      'Paczki z powiatu idą teraz okrężną drogą przez wzgórze. Przez dolinę nawet UAZ nie przejedzie.',
      'Znowu list bez znaczka i bez nazwiska nadawcy. Na poczcie w Nowym Brzegu tylko wzruszają ramionami.',
      'W wagonie przy tunelu podobno dalej leżą worki z czterdziestego siódmego, ale mnie tam nikt nie wyśle.',
      'Rower zostawiłem przy kiosku. W tym błocie łańcuch zaraz rdzewieje i spada co sto metrów.',
    ],
  },
  ekspedientka: {
    roleLabel: 'Ekspedientka',
    lines: [
      'Ocet jest, musztarda jest, zapałki z wczorajszej dostawy. Po masło proszę pytać po piętnastej.',
      'Niech pan nie staje w drzwiach, bo przeciąg i cała podłoga zaraz w białych śladach od soli.',
      'Ludzie pytają o baterie do latarek, a w hurtowni powiedzieli, że priorytet ma zapora i milicja.',
      'Na zeszyt już nie daję. Sami widzicie, jakie czasy, remanent mam w przyszłym tygodniu.',
      'Kierownik kazał zdjąć z wystawy stare afisze, ale szyba tak zaparowana, że nikt i tak nie czyta.',
      'Puste butelki przyjmuję tylko umyte i bez etykiet. Skrzynek i tak nie ma gdzie stawiać.',
    ],
  },
  kierowca: {
    roleLabel: 'Kierowca PKS',
    lines: [
      'Autosan ledwo wszedł na górkę przy Przypławiu. Szosa rozmiękła od deszczu jak glina.',
      'Paliwo na kartki i jeszcze dolewają jakieś świństwo na bazie. Filtr zapycha się co kurs.',
      'Ostatni autobus do powiatu odjeżdża przed zmrokiem. Jak mgła siądzie na zakrętach, nie jadę.',
      'Opony łyse, ale w magazynie mówią, że przydział na nasze koło będzie dopiero po żniwach.',
      'Światła mijania trzeba trzymać włączone nawet w południe. Na tym odcinku człowieka nie widać z dwudziestu kroków.',
      'Na dachu wiozłem bańki z mlekiem i skrzynkę chleba. Dobrze, że choć hamulce jeszcze łapią.',
    ],
  },
  milicjant: {
    roleLabel: 'Funkcjonariusz MO',
    lines: [
      'Dokumenty proszę mieć zawsze przy sobie. Po dwudziestej drugiej bez przepustki nie kręcimy się nad wodą.',
      'Patrol Nysą stoi przy wyjeździe na Nowy Brzeg. W rejonie śluz obowiązuje zakaz wstępu dla postronnych.',
      'Widział pan kogoś z radioodbiornikiem przy rozlewisku? Ostatnio za dużo zakłóceń w eterze.',
      'Nie podchodzić do uszkodzonych słupów i drutów. Pogotowie energetyczne nie ma dziś wozu.',
      'Kto zostawi łódź bez łańcucha, będzie składał wyjaśnienia na posterunku u sierżanta Kowalczyka.',
      'Wszystko zgłaszać dyżurnemu. Na własną rękę w głąb doliny nikt nie chodzi, jasne?',
    ],
  },
  pielegniarka: {
    roleLabel: 'Pielęgniarka',
    lines: [
      'W Sanatorium Brzezina od rana dziwnie cicho. Nawet chorzy nie wychodzą na werandę.',
      'Chloru nie żałujemy, a i tak czuć ten słony wilgotny chłód od strony lasu.',
      'Korytarz na pierwszym piętrze trzeba wietrzyć tylko do południa. Później mgła wchodzi prosto w okna.',
      'Proszę nie stukać butami przy wejściu do holu. Doktor Krystyna wciąż porządkuje stare karty.',
      'Bandazy i jodyny mamy jeszcze zapas, gorzej z ciepłą wodą, bo ciśnienie na kotłowni siada.',
      'Niektórzy pacjenci twierdzą, że w nocy słyszą z dołu dzwonek, choć na dole nikt już nie mieszka.',
    ],
  },
  technik: {
    roleLabel: 'Technik Zapory',
    lines: [
      'Na trzeciej turbinie ciśnienie znowu skacze. Stare manometry kłamią, trzeba słuchać korpusu.',
      'W Zaporze 47 wszystko trzyma się na przedwojennych śrubach i betonowej łacie z siedemdziesiątego dziewiątego.',
      'Kraty przelewowe znów zapchane gałęziami i śmieciem z doliny. Ręcznie czyścimy co zmianę.',
      'Transformator buczy na pół skali, ale w sieci i tak mruga. Coś bierze prąd od strony lasu.',
      'Jak poziom w zbiorniku drgnie o pół metra bez rozkazu z centrali, to nie jest zwykły opad.',
      'Klucze do sterowni wiszą na tablicy pod kontrolą. Bez wpisu do książki dyżurów nikt ich nie rusza.',
    ],
  },
  wartownik: {
    roleLabel: 'Wartownik',
    lines: [
      'Dalej nie ma przejścia. Teren objęty ochroną zakładu, zawracać na drogę główną.',
      'Nie stać przy siatce i nie zaglądać do środka. Z wieżyczki wszystko widać jak na dłoni.',
      'Zmiana miała być o szóstej, a ciężarówki z bazy nie ma. Radio tylko trzeszczy.',
      'Sól na butach chrupie tak głośno, że nawet psa nie trzeba, żeby usłyszeć obcego.',
      'Zostawiłeś coś za murem? To zostaw w spokoju. Nikt stąd niczego nie wynosi bez kwitu.',
      'Przy złej pogodzie nie palimy nawet pod wiatą. Komendant zaraz robi aferę o światło.',
    ],
  },
  cien: {
    roleLabel: 'Cień z 1947',
    lines: [
      'Zaraz ma odejść pociąg na Przypław. Tylko zegar na rynku znów stanął przed jedenastą.',
      'Nie pamiętasz, gdzie stoi sklep rzeźnika? Wczoraj tu był, za tą białą mgłą.',
      'Listopad czterdziestego siódmego trwa za długo. Okna mokre od rana, a lampa na rogu nie gaśnie.',
      'Mieliśmy wrócić po żniwach, tak powiedzieli w urzędzie. Woda miała zejść do niedzieli.',
      'Gdy patrzysz w szybę od swojej strony, widzisz tylko deszcz. Po naszej dalej świecą się sienie.',
      'Nie wołaj nikogo po imieniu przez wodę. Rzeka lubi odpowiadać cudzym głosem.',
    ],
  },
  robotnik: {
    roleLabel: 'Robotnik',
    lines: [
      'Przy takich warunkach powinni dać dodatek za wilgoć, ale majster mówi, że norma jest norma.',
      'Taczki grzęzną w błocie po same osie. Jedna fura żwiru i człowiek mokry do pasa.',
      'Młotek i łopata całe w białym nalocie. Po robocie trzeba wszystko oliwić, bo zje do rana.',
      'Mieliśmy łatać groblę przed deszczem, a teraz woda sama pokazuje, gdzie było źle zrobione.',
      'W baraku stoi termos z herbatą bez cukru. Przerwa dziesięć minut i wracamy na skarpę.',
      'Jak tak dalej pójdzie, do zimy rozkopiemy pół doliny i nikt nie powie, po co to właściwie jest.',
    ],
  },
};

const lastBarkIndex = new Map<string, number>();

export function pickAmbientBark(npcId: string, role: AmbientRole): { roleLabel: string; text: string } {
  const group = AMBIENT_BARKS[role];
  const count = group.lines.length;
  if (count === 0) {
    return { roleLabel: group.roleLabel, text: '' };
  }
  const prev = lastBarkIndex.get(npcId);
  let idx = Math.floor(Math.random() * count);
  if (count > 1 && prev !== undefined && idx === prev) {
    idx = (idx + 1 + Math.floor(Math.random() * (count - 1))) % count;
  }
  lastBarkIndex.set(npcId, idx);
  return {
    roleLabel: group.roleLabel,
    text: group.lines[idx],
  };
}

export const GUIDE_NPCS: readonly GuideNpcDef[] = [
  {
    id: 'guide_przewodnik_przyplaw',
    name: 'Inż. Kazimierz',
    role: 'Przewodnik Melioracyjny',
    badge: 'INFO',
    region: 'stary_przyplaw',
    x: -8,
    z: -304,
    coatColor: 0x4b5b49,
    accentColor: 0xb99a5b,
    hatKind: 'fedora',
    greeting:
      'Dzień dobry. Prowadzę pomiary poziomów w tej dolinie od dwudziestu lat. Jeśli nie wie pan, dokąd teraz da się przejść suchą nogą, chętnie wskażę kierunek.',
    options: [
      {
        label: 'Jak podzielona jest dolina i poziomy wody?',
        reply:
          'Przy wysokiej wodzie (+4,8 m) trzymają się wyżyny: Stary Przypław, Nowy Brzeg, Sanatorium „Brzezina”, Zapora 47, Baza R-47 i wschodni brzeg. Dopiero po otwarciu kolejnych śluz odsłaniają się Zatopiona Stacja, „Solnik”, a potem Wyrobiska, Cmentarzysko Barek i samo Dno Rzeki.',
      },
      {
        label: 'Jak działają śluzy melioracyjne?',
        reply:
          'Śluzy spuszczają wodę stopniowo, żeby nie zerwać nasypów. Każdą obsługuje się ręcznym mechanizmem przy kanale, gdy ma się klucz albo zgodę z nastawni. Po każdym zrzucie sprawdzaj mapę — stare groble i perony wychodzą wtedy z mgły.',
      },
      {
        label: 'Po co mi sonar i radio?',
        reply:
          'Sonar wyłapuje zatopione konstrukcje, skrzynie i anomalie ukryte pod powierzchnią albo w gęstej mgle. Radio z kolei zbiera komunikaty hydrologiczne, sygnały Morse’a i nagrania z dawnych lat — czasem na jednej częstotliwości usłyszysz więcej niż na posterunku.',
      },
      {
        label: 'Gdzie najbezpieczniej iść na początku?',
        reply:
          'Zajrzyj najpierw do Starego Przypławia i na rynek w Nowym Brzegu. Tam znajdziesz aptekę, kiosk, posterunek MO i dyspozytora PKS — łatwiej tam uzupełnić zapasy i zebrać informacje przed zejściem niżej.',
      },
    ],
  },
  {
    id: 'guide_kioskarka_nowy_brzeg',
    name: 'Pani Jadwiga',
    role: 'Kiosk „Ruch” i Handel',
    badge: 'SKLEP',
    region: 'nowy_brzeg',
    x: 248,
    z: -238,
    coatColor: 0x7c3e45,
    accentColor: 0xd8c38a,
    hatKind: 'kerchief',
    greeting:
      'Słucham serdecznie! Prasa wczorajsza, zapałki suche, a pod ladą znajdzie się i coś konkretniejszego dla kogoś, kto łazi po rozlewisku.',
    options: [
      {
        label: 'Pokaż towar — Stragan Polowy',
        reply:
          'Proszę bardzo, wykładam na ladę wszystko, co mam sprawdzone i suche. Pył solny też przyjmuję, bo ludzie teraz wyżej go cenią niż drobne.',
        opensShop: true,
      },
      {
        label: 'Co ważnego znajdę w Nowym Brzegu?',
        reply:
          'Od rynku masz blisko wszędzie: Ratusz z archiwum USC stoi od północnej strony placu, Kino „Bałtyk” tuż obok, Posterunek MO po zachodniej stronie, a Apteka „Pod Zdrojem” po wschodniej. Pani Stanisława w aptece zna wszystkie stare plotki.',
      },
      {
        label: 'Co ludzie mówią w mieście w tym roku?',
        reply:
          'Że znowu woda stoi za długo i że z Zapory 47 nikt nie dzwoni do gminy. Jedni gadają o awarii, drudzy o tym, co tam było w czterdziestym siódmym. A kierowca PKS-u przysięgał, że widział światła za bazą radarową.',
      },
      {
        label: 'Masz może dzisiejszą gazetę albo baterie?',
        reply:
          'Gazetę przywożą dopiero jak autobus się przebije przez błoto za mostkiem. A baterie rozkupili rano pracownicy elektrowni — chyba znowu im coś na tablicy mrugało.',
      },
    ],
  },
  {
    id: 'guide_mechanik_pks',
    name: 'Majster Czesław',
    role: 'Dyspozytor PKS',
    badge: 'TRANSPORT',
    region: 'nowy_brzeg',
    x: 284,
    z: -268,
    coatColor: 0x3b4d5c,
    accentColor: 0xc27b38,
    hatKind: 'cap',
    greeting:
      'Cześć. Tablica odjazdów trochę się rozjechała przez deszcz, ale jak chcesz wiedzieć, czym i którędy dziś przejedziesz po dolinie, to dobrze trafiłeś.',
    options: [
      {
        label: 'Jak działają przystanki i kursy PKS?',
        reply:
          'Przystanki PKS łączą suche punkty regionu — korzystasz z tablicy na postoju i oszczędzasz nogi. Pamiętaj tylko, że kurs do niższych dzielnic ruszy dopiero wtedy, gdy woda opadnie i droga wyjdzie spod lustra.',
      },
      {
        label: 'Czym się jeździ po tych szosach?',
        reply:
          'Głównie Autosanem H9-21, a po błocie to najlepiej Żukiem, Nysą albo UAZ-em z milicji. Osobówki typu Maluch czy Polonez grzęzną przy pierwszym wyboju, więc jak znajdziesz sprawny wóz na trasie, pilnuj prześwitu.',
      },
      {
        label: 'Co z torem na Zatopioną Stację i drezyną?',
        reply:
          'Na nasypie od strony Nowego Brzegu stoi stara drezyna ręczna. Jak woda zejdzie do drugiego poziomu, można nią dojechać do peronu Zatopionej Stacji i dalej w stronę tunelu kolejowego, gdzie odstawiono wagon pocztowy.',
      },
      {
        label: 'Jak dostać się dalej po wodzie?',
        reply:
          'Po rozlewisku nie popłyniesz na dętce. Z Józefem w Starym Przypławiu można ugadać się w sprawie łodzi — tylko miej ze sobą latarkę i nie podpływaj za blisko wraków bez sprawdzenia dna.',
      },
    ],
  },
  {
    id: 'guide_handlarz_barki',
    name: 'Szyper Antoni',
    role: 'Kupiec Rzeczny',
    badge: 'SKLEP',
    region: 'cmentarzysko_barek',
    x: 260,
    z: 252,
    coatColor: 0x3f4742,
    accentColor: 0x9fa88f,
    hatKind: 'beret',
    greeting:
      'Ahoj, sucha duszo. Na tym cyplu wszystko śmierdzi smołą i rdzą, ale czasem z mułu wyjdzie rzecz warta więcej niż cały stragan w mieście.',
    options: [
      {
        label: 'Handluj za Pył Solny',
        reply:
          'Pokaż, co przyniosłeś. Oddaję solidny sprzęt w zamian za czysty Pył Solny — przydaje się i do lamp, i do handlu z ludźmi znad wyrobisk.',
        opensShop: true,
      },
      {
        label: 'Jak wyławiać zatopione skrzynie?',
        reply:
          'Szukaj śladów lin, boi i odczytów sonaru między wrakami barek. Kiedy namierzysz skrzynię z ładunkiem, użyj wciągarki — czasem trzeba najpierw spuścić wodę niżej, żeby nie szarpać hakiem w ciemno.',
      },
      {
        label: 'Co jest w Latarni Rzecznej?',
        reply:
          'Stara soczewka i izba latarnika, parę kroków stąd. Przy mgle światło ledwo się przebija, ale w środku zostały zapiski i stare ostrzeżenia dla barek. Warto tam zajrzeć, kiedy próg odsłoni wejście.',
      },
      {
        label: 'Gdzie jeszcze szukać sprzętu po odpływie?',
        reply:
          'Na wschód stąd, przy Osadzie Rybackiej „Mielizna”, ludzie zostawili sieci i bębny na liny. A jak woda zejdzie całkiem do zera, otwiera się Dno Rzeki — wtedy na wierzch wychodzą rzeczy starsze od samej zapory.',
      },
    ],
  },
  {
    id: 'guide_dyzurny_sanatorium',
    name: 'Pielęgniarz Stefan',
    role: 'Informacja Sanatorium',
    badge: 'INFO',
    region: 'sanatorium_brzezina',
    x: -286,
    z: -456,
    coatColor: 0xc2c6bf,
    accentColor: 0x4f7c8a,
    hatKind: 'cap',
    greeting:
      'Proszę ciszej, echo niesie się po całym podjeździe. Jeśli szuka pan informacji o „Brzezinie” albo drodze na północ, mogę powiedzieć, co wolno.',
    options: [
      {
        label: 'Jaka jest historia Sanatorium „Brzezina”?',
        reply:
          'Przed wojną leczono tu choroby płuc, bo powietrze nad skarpą było suche i czyste. Po czterdziestym siódmym część sal zamknięto, a w holu i gabinetach hydroterapii została tylko doktor Krystyna z dokumentacją z końca lat siedemdziesiątych.',
      },
      {
        label: 'Jak dojść do Elektrowni Wodnej „Zapora 47”?',
        reply:
          'Drogą po wzgórzu na wschód stąd wyjdziesz prosto na koronę zapory. Uważaj na barierki i na hałas turbin — pod betonowym murem działa jeszcze turbinownia i sterownia zrzutu wody.',
      },
      {
        label: 'Co wiadomo o Bazie Radarowej R-47?',
        reply:
          'Stoi dalej na północny wschód, za ogrodzeniem z drutu kolczastego. Formalnie to zwykły obiekt łączności, ale anteny kręcą się tam bez przerwy i w nocy słychać od niej zakłócenia nawet na naszych radioodbiornikach.',
      },
      {
        label: 'Czy w środku można wejść bez przepustki?',
        reply:
          'Do holu głównego i recepcji wejdziesz bez problemu. Trzymaj się z daleka od zamkniętej Sali 1979, dopóki nie porozmawiasz z doktor Krystyną — klucze i karty zabiegowe trzyma wyłącznie u siebie.',
      },
    ],
  },
];
