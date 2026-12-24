/**
 * Pokłosie: jak mieszkańcy witają gracza po zakończeniu swojej historii.
 * Klucz `*` działa przy każdym finale, dla którego nie ma osobnej kwestii.
 */
import type { GameSnapshot } from '../types/game';

type Lines = Record<string, string>;

const VALLEY: Record<string, Lines> = {
  jozef: {
    przerwanie_paktu:
      'Dzień dobry, panie Wójcik. Ludzie mnie wołają od rana. „Józek, podaj linę”, „Józek, zabierz babcię”. Czterdzieści lat nikt. Człowiek się odwraca i jeszcze nie wie, że to do niego.',
    uwolnienie_matki:
      'Wójcikowa wczoraj płynęła. Zapłaciła mąką i powiedziała: „Zofia jestem, zapisz pan”. Zapisałem. A reszta zeszytu jak pusta, tak pusta. Nie mówię, że źle. Mówię, że widzę.',
    zamiana_imion: 'Wójcik wsiada. Siadać na środku, jak zawsze. Imienia nie zapytam, bo wiem, że nie ma. Matka zdrowa. Pytała, kto jej co rano odgarnia śnieg sprzed progu.',
    wieczna_cisza: 'Woda stoi. Wójcik stoi. Ja też stoję, bo co mam robić. Tylko łódź jakoś ciągle obraca się dziobem w stronę kamienia.',
    pociag_widmo: 'Wrócił Wójcik? Myślałem, że pociąg w jedną stronę. …Aha. Zapomniał Wójcik parasola. Niech będzie, że parasola.',
    prawda_obiektu_04: 'Czterdzieści lat nie mówiłem imion, żeby rzeka nie słyszała. A tu się okazuje, że słuchał ktoś z telefonem. Teraz mówię głośno. Niech sobie zapisze, cholera jedna.',
  },
  tomasz: {
    uwolnienie_matki: 'Mów ciszej, matka drzemie. Naprawdę drzemie, chrapie nawet. Nie pyta, kim jestem. Popatrzyła na moje ręce i powiedziała: „Ty nie jesteś mój, ale siadaj, bo wystygnie”.',
    zamiana_imion: 'Znam cię skądś. Nie mów. …Z łóżka pod oknem. Cegła była po twojej stronie. Wejdź, tylko cicho, bo ona się przestraszy, że płacze i nie wie czemu.',
    '*': 'Podłoga sucha. Siedzę, bo wstawać nie ma po co. Zdejmij buty i siądź ze mną. Nie musimy rozmawiać, byle ktoś był w sieni.',
  },
  marek: {
    przerwanie_paktu:
      'Czytam kronikę na głos, codziennie po jednej stronie, przy otwartych drzwiach. Wczoraj dopisał się pierwszy chrzest od lat. Rodzice pytali, czy imię może być zwyczajne. Powiedziałem, że im zwyklejsze, tym lepiej.',
    uwolnienie_matki: 'Piąty wers stoi jak wyryty. Szósty już zaczyna się rozmazywać. Niech pan nie patrzy na mnie, jakbym miał rozgrzeszenie w szufladzie. Sam dopisałbym najpierw swoją matkę.',
    wieczna_cisza: 'Zamknąłem kronikę i postawiłem na niej doniczkę. Kazanie o cierpliwości mam gotowe. Problem w tym, że słuchają go same mokre ławki i chyba się z nim zgadzają.',
    '*': 'Czternasty listopada będę odtąd wpisywał normalnie, jak każdy dzień. Pogoda, intencja, liczba osób. Nie wie pan, jaki to luksus, taki dzień bez znaczenia.',
  },
  irena: {
    przerwanie_paktu: 'Puszczam komedię. Znalazłam ją na dnie szafy, z Dymszą. Ludzie śmiali się w złych miejscach, bo odwykli. Kobieta z ostatniej klatki kupiła bilet i usiadła w trzecim rzędzie. Normalny, sto złotych.',
    '*': 'Wyjęłam starą taśmę z projektora i nie wiem, co założyć. Tyle lat ta sama szpula. Proszę usiąść, popatrzymy chwilę na białe światło. Też ładne.',
  },
  kowalczyk: {
    przerwanie_paktu:
      'Stan osobowy: jeden. Stan na zewnątrz: cała ulica. Przyszli odebrać swoje karty z kartoteki C i każdy chciał pokwitować. Kończą mi się długopisy. Składam raport z wielką radością. Tego w raporcie nie ma.',
    '*': 'Wczoraj po zmroku doszedłem do kiosku i z powrotem. Dwieście czternaście kroków. Melduję, że nic się nie stało. Dzisiaj planuję iść dalej, bez notatki służbowej.',
  },
  stanislawa: {
    przerwanie_paktu: 'Synku, pierwszy raz sprzedałam dzisiaj coś na kaszel. Zwykły kaszel, od przeciągu! Prawie się popłakałam nad ladą. Weź cukierka ślazowego. Na koszt apteki.',
    '*': 'Melisy zostało na trzy zimy, a nikt po nią nie przychodzi. Śpią albo udają. Ty nie śpisz, widzę po oczach. Usiądź, zaparzę dwie, bo ja też udaję.',
  },
  halina: {
    przerwanie_paktu:
      'Trzydzieści dwie prace pod tytułem „Co będzie jutro”. Zuzia napisała: „Nie wiem, ale mama mówi, że kluski”. Najlepsza ocena w historii tej szkoły. Zapisałam ją czerwonym i nie drżała mi ręka.',
    wieczna_cisza: 'Zuzia, przepisz równo. …Zuzia pyta, czy pan jest tym, który nie przeczytał. Powiedziałam, że nie wolno pytać dorosłych o takie rzeczy. A ona, że to nie było pytanie.',
    '*': 'Zadałam im na jutro wczoraj. Mają opisać poprzedni dzień, tylko ten jeden, i nic nie zgadywać. Zadziwiająco trudne. Sama siedziałam nad tym do północy.',
  },
  boleslaw: {
    przerwanie_paktu:
      'Opóźnienie: czterdzieści lat i osiem minut. Musiałem dokleić kartkę, bo rubryka jest na trzy cyfry. Teraz czekam na planowy z Nowego Brzegu. Spóźnia się pięć minut i aż mi się serce śmieje.',
    pociag_widmo: 'Machałem lampą, dopóki było co widzieć. Tor jest teraz pusty i czysty, można po nim spacerować. Zwrotnicę zostawiłem na wprost. Tak na wszelki wypadek, gdyby komuś się tam nie spodobało.',
    '*': 'Nasmarowałem dźwignię i nie ma po co jej ruszać. Trzymam rękę obok. Kolejarz nie umie tak od razu puścić.',
  },
  wladyslaw: {
    przerwanie_paktu: 'Melduję: czternastka otwarta. Przyszedł człowiek, popatrzył na kreski, wyjął z kieszeni ołówek i postawił ostatnią, w poprzek. Podziękował. Mnie! Nie wiem, w której rubryce się to wpisuje.',
    '*': 'Klucze oddałem do ewidencji, a ręka dalej ich szuka przy pasie. Proszę chodzić, jak pan chce. Linię na podłodze zmyłem.',
  },
  leon: {
    przerwanie_paktu: 'Świecę normalnie, dla barek. Dwie dzisiaj przeszły, jedna z węglem, druga z choinkami, jakiś wariat w listopadzie. Mgła też jest. Zwykła. Nic nie mówi, tylko moczy.',
    '*': 'Zagwizdałem dziś przy barkach, specjalnie. Czekałem, czy coś odpowie. Odpowiedział kaczor. Dobrze gwiżdże, lepiej ode mnie.',
  },
  henryk: {
    '*': 'Stopery oddałem wnukom, niech mierzą wyścigi żuków. Wał w turbinie przestał drżeć o pełnej godzinie. Pierwszej nocy nie mogłem przez to zasnąć, a drugiej spałem jak kamień.',
  },
  ryszard: {
    '*': 'Obywatelu, zdjęto mnie z warty. Sam się zdjąłem, bo rozkaz nie przyszedł, a zima tak. Radiostację zostawiam włączoną. Gdyby ktoś pytał, czy ktoś słucha, to niech wie, że tak.',
  },
  archiwista: {
    przerwanie_paktu:
      'Spis zdawczy gotowy. W rubryce „komu przekazano” wpisałam: mieszkańcom. Przychodzą, czytają, płaczą, pytają o toaletę. Archiwum działa. Ręce już mi się goją, proszę zobaczyć.',
    prawda_obiektu_04: 'Przesłuchiwali mnie dwa dni i podawali zwykłą wodę. Powiedziałam wszystko, z sygnaturami. Na koniec protokolantka zapytała, czy zapiąć mi mankiet. Dopiero wtedy się rozkleiłam.',
    '*': 'Dyrektor nie dzwoni od tygodnia. Podnoszę słuchawkę i sprawdzam, czy jest sygnał. Jest. Wie pan, że sygnał to ton a? Nigdy wcześniej nie miałam czasu posłuchać.',
  },
  przeor: {
    przerwanie_paktu:
      'Urny stoją otwarte i puste, a ja sadzę w nich pelargonie. Gliniane, z dziurką, jakby od początku miały być doniczkami. Kartki roznieśliśmy po domach. Twoją schowałem w brewiarzu, bo ty już się znasz.',
    '*': 'Liczę urny co wieczór i co wieczór wychodzi inaczej. Kiedyś by mnie to przeraziło. Teraz myślę, że widocznie ktoś w nocy przychodzi po swoje.',
  },
};

const MINE: Record<string, Lines> = {
  jadwiga: {
    case2_ending_mercy: 'Centralka milczy, niech pan posłucha, jak ładnie. Budzik odwróciłam do pokoju. O czterdzieści siedem popatrzyłam na furtkę, nikt nie wszedł i dalej stałam na nogach. To już coś.',
    case2_ending_arrest: 'Piętnaście lat. Ludzie gratulują, jakbym je wygrała na loterii. Niech pan siada, ugotowałam na dwoje. Tym razem specjalnie, bo wiedziałam, że pan przyjdzie.',
    case2_ending_press: 'Dostałam naganę na piśmie za „użycie centrali niezgodne z przeznaczeniem”. Oprawiłam ją i powiesiłam obok ślubnego. Wiktor by się śmiał. Śmiał się rzadko i zawsze nosem.',
  },
  zieba: {
    '*': 'Przy środkowym stole siedzi nas teraz sześciu i kłócimy się o sól. W kopalni soli! Romkowej matce zaniosłem węgiel. Nie przepędziła. Kazała mi zaśpiewać „Cichą wodę” i płakała, że fałszuję tak samo.',
  },
  kret: {
    '*': 'Licznik dni bez wypadku zacząłem od zera. Mam już kilka i pilnuję ich jak kurcząt. Kromki przy kanale dalej zostawiam. Teraz ktoś na odwrocie papieru pisze „dziękuję”. Drukowanymi.',
  },
  wanda: {
    case2_ending_mercy: 'Zaciął się przy Lisie. Pan słyszał. Czekałam na to dwadzieścia pięć lat i myślałam, że będę się śmiała. A mnie się zrobiło go szkoda, na jakieś cztery sekundy. Proszę tego nie zapisywać.',
    case2_ending_arrest: 'Mam okno. Farba olejna, Planty wiosną, jeden gołąb za duży. Pacjenci pytają, czemu się uśmiecham przy szyciu. Proszę stanąć, gdzie pan chce, i tak słyszę.',
    case2_ending_press: 'Rano pod punktem stała kolejka. Nikt nie był chory. Każdy mówił, że przyszedł zmierzyć ciśnienie, i każdy trzymał mnie za rękę o sekundę za długo. Tym razem wiedziałam dlaczego.',
  },
  kazimierz: {
    case2_ending_mercy: 'Słyszałeś, jak odpowiedziałem? Bałem się, że mi głos ugrzęźnie, dwadzieścia pięć lat go oszczędzałem. Na górę jeszcze nie idę. Jutro. Najpierw muszę się ogolić.',
    case2_ending_arrest: 'Byłem na górze, synu. Głośno, szeroko i wszystko w innym kolorze, niż pamiętałem. Zszedłem tylko po hełmy, bo chłopakom obiecałem. Wezmę po dwa na raz.',
    case2_ending_press: 'Smalec z talerza, na stojąco, przy ludziach. Kret mówi, że z talerza lepszy. Ja nie wiem, ja się wzruszyłem i nic nie poczułem.',
  },
  borowski: {
    case2_ending_mercy: 'Szlaban był otwarty, pan widział? Mógłbym pojechać, dokąd chcę. Doszedłem do posterunku i zapytałem, czy mają wolne krzesło. Wróciłem tylko po szczoteczkę.',
    case2_ending_arrest: 'Czekam na samochód. Pozwolili mi się spakować. Wie pan, co wziąłem? Kartkę i stary znaczek, numer siedemnaście, sprzed awansu. Reszta jest dyrektora, a ja już nim nie jestem.',
    case2_ending_press: 'Pan będzie tak dobry i nie zapala papierosa. Od dymu mi się mylą. Czyż, Drozd, Dudek, Gołąb… Widzi pan, prawie umiem już bez kartki.',
  },
};

const CITY: Record<string, Lines> = {
  kowal: {
    capital_ending_lista: 'Dzień dobry. Podali mi dziś w sklepie resztę do ręki, a nie na ladę. Zauważyłem, że odróżniam. …Kasztana? Numer czterdzieści siedem. Dalej liczę, tylko już nie wiem po co.',
    capital_ending_wstyd: 'Proszę się przysiąść, jeśli się pan nie boi, że ktoś zobaczy. Ławka jest teraz zawsze wolna. To jedyna zaleta. Herbata zresztą też, zimna, jak lubię.',
    capital_ending_kasztany: 'Nie wracam, tylko po płaszcz. Wie pan, że ona dalej myli się w dwudziestym trzecim takcie? Specjalnie. Zapytałem. Powiedziała: „Żebyś wiedział, że to ja”.',
    capital_ending_mozaika: 'Rozprawa w środę. Hela narzuciła porządek dzienny obrońcy, sędziemu i woźnemu. Nina przyjeżdża autobusem. Nie spałem całą noc i nie pamiętam, kiedy ostatnio tak dobrze nie spałem.',
  },
  maja: {
    capital_ending_lista: 'Trzydzieści jeden nazwisk, których nikt nie chciał wydrukować. Teraz leżą w bibliotece: sygnatura, pieczątka, wszystko. Siadaj, Hydro. Kawa zimna, bo czekałam, a ty jak zwykle.',
    capital_ending_wstyd: 'Miałam gotowy tytuł i wykreśliłam go dwanaście razy. Wszystko w nim było prawdą i nic się nie zgadzało. Zamów mi kawę. Taką do połowy.',
    capital_ending_kasztany: 'Kandydat uciekł w noc wyborczą z dwiema torebkami kasztanów. Naczelny pyta o motyw polityczny. Napisałam: „Czwartek”. Skreślił. Dopisałam jeszcze raz.',
    capital_ending_mozaika: 'Nie patrz tak, mam farbę na nosie, wiem. Drukujemy trzeci dodruk. Dziadek z kiosku zapytał, czy to prawda, a ja powiedziałam „tak” i nie musiałam dodawać żadnego „ale”.',
  },
  helena: {
    capital_ending_lista: 'Po pierwsze, herbata. Po drugie… Wie pan, że od niedzieli nie ułożyłam żadnego porządku dziennego? Wstaję i patrzę, co się wydarzy. Przerażające. Polecam.',
    capital_ending_wstyd: 'Uratowałam go. Proszę to zapisać dokładnie tak, bez przymiotnika. W poniedziałek zgłaszam się na komendę, z własną maszyną do pisania. Do tego czasu mam jeszcze herbatę.',
    capital_ending_kasztany: 'Przyszła depesza. Trzy słowa. Czytam ją rano i wieczorem, jak receptę. Proszę mi nic nie mówić o wyborach. Mam wakacje, pierwsze od czterdziestego dziewiątego.',
    capital_ending_mozaika: 'Spakowałam „Lalkę”, pończochy i szczoteczkę. Torba stoi w przedpokoju, tym razem wiem, po co. Niech pan usiądzie. Nalałam cztery i żadna nie jest na zapas.',
  },
  sowa: {
    capital_ending_mozaika: 'Wyłączyłem wszystko. Cały regał. Najpierw było strasznie, a potem usłyszałem, że w piwnicy mieszka świerszcz. Cały czas tu był. Trzy lata nasłuchu i nie złapałem świerszcza.',
    '*': 'Radio naprawione. To znaczy było sprawne, ale teraz też działa. Nadaję codziennie o dwudziestej drugiej pięćdziesiąt osiem: „Wszystko w porządku”. Niektórzy dzwonią i pytają, czy na pewno.',
  },
  radecki: {
    '*': 'Złożyłem legitymację. Zameldowałem to psu, bo komuś musiałem. Popatrzył i poszedł spać. Hasło „Porządek” zdjęli z płotu, a płot się bez niego przewrócił. Proszę wyciągnąć wnioski, ja już wyciągnąłem.',
  },
  bogdan: {
    '*': 'Pomarańczowego lakieru już u nas nie ma, wylaliśmy z Lusią do beczki i zabetonowali. Lusia mówi, że się nie wylewa do beczki. Mówię: Lusia, symbolicznie. A ona: symbolicznie też śmierdzi.',
  },
};

/** Powitanie po finale historii tej postaci albo null, gdy historia trwa (lub finał nic tu nie zmienił). */
export function getAftermathGreeting(npcId: string, s: Pick<GameSnapshot, 'flags' | 'endingReached'>): string | null {
  const flagOf = (prefix: string): string | undefined =>
    Object.keys(s.flags).filter((k) => k.startsWith(prefix) && s.flags[k]).pop();
  const pick = (lines: Lines | undefined, ending: string | null | undefined): string | null =>
    (lines && ending && (lines[ending] ?? lines['*'])) || null;
  if (VALLEY[npcId]) return pick(VALLEY[npcId], s.endingReached);
  if (MINE[npcId]) return pick(MINE[npcId], flagOf('case2_ending_'));
  return pick(CITY[npcId], flagOf('capital_ending_'));
}

/** Kogo po finale Historii I nie ma już na miejscu: echo z sieni gaśnie, Zofia odchodzi od kamienia. */
export function getAbsentNpcs(s: Pick<GameSnapshot, 'endingReached'>): string[] {
  switch (s.endingReached) {
    case 'przerwanie_paktu':
    case 'pociag_widmo':
    case 'prawda_obiektu_04':
      return ['tomasz', 'zofia'];
    case 'uwolnienie_matki':
    case 'zamiana_imion':
      return ['zofia'];
    default:
      return [];
  }
}
