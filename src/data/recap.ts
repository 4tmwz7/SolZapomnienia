/**
 * recap.ts — „Notatnik śledztwa”: streszczenie historii w głosie hydrologa.
 *
 * Zdania układają się w porządku opowieści, a nie w kolejności odkryć: każde pojawia się dopiero
 * po swoim zeznaniu albo wyborze, więc notatnik niczego nie zdradza wcześniej. Na końcu stoi
 * pierwsze pytanie bez odpowiedzi — po przerwie w graniu widać od razu, na czym stanęło.
 */
import { givenThings } from './foundThings';
import type { GameSnapshot, StorylineId } from '../types/game';

type State = Pick<GameSnapshot, 'solvedTestimonies' | 'flags' | 'endingReached'>;

interface Line {
  /** potrzebne zeznanie */
  t?: string;
  /** potrzebna flaga (wybór albo rozmowa) */
  f?: string;
  /** flaga, która wyklucza zdanie (nowszy stan sprawy) */
  not?: string;
  text: string;
}

interface Recap {
  intro: string;
  /** akapity */
  parts: Line[][];
  /** pytanie, dopóki zeznanie nie jest gotowe */
  open: Array<[testimony: string, question: string]>;
  /** wszystko wyjaśnione, historia jeszcze nie skończona */
  ready: string;
  done: string;
}

export interface StoryRecap {
  paragraphs: string[];
  /** ostatnia linijka notatnika: otwarte pytanie, wezwanie do finału albo podpis pod sprawą */
  closing: string;
}

const RECAPS: Record<StorylineId, Recap> = {
  main: {
    intro:
      'Przysłali mnie zmierzyć poziom rzeki. Rzeka stoi o cztery metry za wysoko, a wszyscy we wsi mówią do mnie tak, jakby kogoś im brakowało i nie wypadało zapytać kogo. Mama postawiła dla mnie kubek, zanim zapukałem.',
    parts: [
      [
        { t: 'test_1', text: 'W 1947 roku w zakrystii podpisano pakt: wieś oddała rzece imiona, żeby woda oszczędziła dachy. W spisie została luka po imieniu Zofii, mojej matki.' },
        { t: 'test_11', text: 'Tamtej nocy umowę miał odwieźć pociąg numer 47. Nie dojechał. Bolesław do dziś trzymał dla niego zwrotnicę.' },
        { t: 'test_12', text: 'Podpisy składano w zatopionej nawie, przy świetle latarni, z wodą po kolana.' },
        { t: 'test_9', text: 'Mam metrykę matki. Rzeka czytała umowę na głos, a jej podpis nie miał głosu. Teraz jest co oddać i komu.' },
      ],
      [
        { t: 'test_2', text: 'Mama wraca do domu nocami. Stawia kubek przy wiadrze, puka paznokciem i nie pamięta, jak ma na imię.' },
        { t: 'test_14', text: 'Głos, który odpowiadał jej w sieni, to nie Tomasz. Mój brat zmarł w 1979 roku, a Obiekt 04 puszczał jego nagranie. Dyrektor zanotował, że działa bez zarzutu.' },
        { t: 'test_16', text: 'Przedtem trzymali Tomka w „Brzezinie”. Nie leczyli tam płuc, tylko płukali ludziom pamięć. Prosił, żeby mu nie podawać solanki, bo zabiera mu obraz bramy.' },
        { t: 'test_10', text: 'Milicja miała mamę w trzech kartotekach naraz i w żadnej nie wpisała nazwiska. Kowalczyk wreszcie podpisał raport zwykłym długopisem.' },
      ],
      [
        { t: 'test_17', text: 'Powódź nie była wypadkiem. O drugiej czternaście ktoś kazał zamknąć zasuwy i nie włączać syren, chociaż na grobli paliły się lampy.' },
        { t: 'test_18', text: 'Baza na wyspie nie pilnowała nieba. Przez czterdzieści lat zagłuszała wołanie z dna.' },
        { f: 'ryszard_odpowiedzial', text: 'Dzisiaj ktoś wreszcie odpisał. Zostawiłem Ryszarda przy kluczu: nadaje powoli, a po drugiej stronie pytają, czy nie zmarzł.' },
        { t: 'test_13', text: 'Stary Przypław, po którym chodzę, to makieta w skali jeden do jednego. Prawdziwa wieś leży kilometr dalej, pod pierwszą falą.' },
        { t: 'test_20', text: 'Pod miastem wykopali zbiornik na imiona. Generator trzymał je w solance, żeby się nie rozeszły.' },
        { f: 'henryk_syrena', text: 'Henryk obiecał włączyć syrenę. Spóźnioną o czterdzieści lat, ale własną ręką.' },
      ],
      [
        { t: 'test_3', text: 'W „Bałtyku” puszczali kronikę, w której zakrystia zawsze urywa się na tym samym metrze taśmy.' },
        { t: 'test_4', text: 'Na stacji dyżurny woła pociąg, którego nie ma, a dzieci odpowiadają mu chórem.' },
        { t: 'test_5', text: 'U Haliny dzieci zapisały przeszłość i zamknęły zeszyt. Pierwszy raz ktoś tu coś skończył.' },
        { t: 'test_6', text: 'W Solniku siedzieli ludzie, którzy na głos powiedzieli czyjeś imię. Cela czternasta dalej czeka na swoje.' },
        { t: 'test_7', text: 'Śluzę otwiera klucz spod domowej wycieraczki. Trochę mi wstyd, ile dni chodziłem dookoła.' },
        { t: 'test_8', text: 'Leon odpowiada barkom kursem, a nie imieniem. Mgła przestała mówić cudzym głosem.' },
      ],
      [
        { t: 'test_19', text: 'Na pustyni stoi krzyż bez tabliczki, a pod nim pusta skrzynka. Pochowali dziecko, którego rzeka nie dostała.' },
        { t: 'test_15', text: 'To dziecko to ja. Moje imię nigdy nie trafiło do rzeki, więc nie ma jak go zabrać.' },
      ],
    ],
    open: [
      ['test_1', 'Co podpisano w zakrystii w 1947 roku i kto wskazał imiona?'],
      ['test_2', 'Kto chodzi nocą po sieni i stawia kubek przy wiadrze?'],
      ['test_3', 'Czego brakuje w taśmie z „Bałtyku”?'],
      ['test_4', 'Na jaki pociąg czeka dyżurny?'],
      ['test_5', 'Co dzieci Haliny wpisały do zeszytu?'],
      ['test_6', 'Kto siedział w celi czternastej i za co?'],
      ['test_7', 'Czym otwiera się śluzę pod wyrobiskami?'],
      ['test_8', 'Komu odpowiada latarnik we mgle?'],
      ['test_10', 'Dlaczego milicja prowadziła spis zaginionych bez nazwisk?'],
      ['test_11', 'Dlaczego pociąg numer 47 nie dojechał?'],
      ['test_12', 'Co działo się w zatopionej nawie w noc paktu?'],
      ['test_13', 'Co Obiekt 04 ma wspólnego ze Starym Przypławiem?'],
      ['test_14', 'Kto naprawdę mówi głosem Tomasza?'],
      ['test_16', 'Kogo leczono w Sanatorium „Brzezina”?'],
      ['test_17', 'Kto kazał zamknąć zasuwy, zanim zawyły syreny?'],
      ['test_18', 'Czego nasłuchiwała baza na Wyspie Radarowej?'],
      ['test_19', 'Co leży pod krzyżem bez tabliczki na Pustyni Solnej?'],
      ['test_15', 'Czyjej urny brakuje w Krypcie Imion?'],
      ['test_20', 'Po co wykopano najgłębszy krąg Solnika-Bis?'],
      ['test_9', 'Czy da się oddać mamie jej imię?'],
    ],
    ready: 'Wiem już, co kto podpisał. Zostało Słone Źródło i jedno zdanie, którego nikt nie powie za mnie.',
    done: 'Pomiar zakończony. W rubryce „poziom wody” wpisałem datę, a w rubryce „uwagi” po raz pierwszy zabrakło mi miejsca.',
  },
  case2: {
    intro:
      'Osada Szyb-7 nie istnieje na mapach Instytutu, a w jej studniach woda robi się słona. Najwięcej wiedział o tym mierniczy Wiktor Krawczyk. Przyjechałem po jego pomiary i zastałem wdowę przy centralce.',
    parts: [
      [
        { t: 'mine_test_1', text: 'Wiktor nie wpadł do szybu. Zegarek stanął o trzeciej dwanaście, a na dół spadł człowiek, który już nie krzyczał.' },
        { t: 'mine_test_2', text: 'Zginął w Hali Pomp. Stamtąd wywiozła go czternastka ze zdjętą lampą, żeby na tablicy tor wyglądał na pusty.' },
        { t: 'mine_test_3', text: 'Klucz z krwią Zięby ktoś podrzucił. Sztygar skaleczył się wcześniej, kiedy z Wiktorem otwierali Stare Zroby, i milczał, bo dał przyjacielowi słowo.' },
        { f: 'mine_zieba_oczyszczony', text: 'Zięba zjadł dziś śniadanie w stołówce, przy środkowym stole.' },
      ],
      [
        { t: 'mine_test_4', text: 'Za grodzią leży rok 1962. Borowski kazał zabetonować jedenastu żywych ludzi, żeby nikt nie opowiedział o solance w studniach.' },
        { f: 'mine_zieba_swiadek', text: 'Zięba powtórzy to przed prokuratorem. Dwadzieścia pięć lat mówił temu człowiekowi „szczęść Boże”.' },
        { t: 'mine_test_5', text: 'Doktor Lis jest córką jednego z nich. Poprawiła w grafiku jedną kratkę, żeby ściągnąć dyrektora na dół, i znalazła kwity na rdzenie sprzedawane Obiektowi 04.' },
        { f: 'mine_wanda_wyznanie', text: 'Powiedziałem jej, kto odpalił ładunek. Chyba pierwszy raz od tamtej nocy ktoś jej to powiedział.' },
      ],
      [
        { t: 'mine_test_7', text: 'Wiktor widział z Góry Solnej wołgę bez świateł. Zbiegł szybikiem ratunkowym, bo ktoś mógł potrzebować pomocy.' },
        { t: 'mine_test_6', text: 'O trzeciej dwanaście Borowski wysadził Halę Pomp. Wandę wyniósł Kazimierz Wrona, jedenasty z zamurowanych, który od dwudziestu pięciu lat mieszka w kanałach.' },
        { f: 'mine_kazimierz_lampa', text: 'Mam od niego lampę dla Wandy. Należała do jej ojca.' },
        { f: 'mine_kazimierz_apel', text: 'Prosił o jedno: żeby ktoś przeczytał ich nazwiska na głos.' },
        { f: 'mine_jadwiga_prawda', text: 'Jadwiga już wie. Powiedziała: „cały Wiktor”, i odłącza dziś tę linię, żeby przestała brzęczeć.' },
      ],
    ],
    open: [
      ['mine_test_1', 'Dlaczego Wiktor nie krzyczał, kiedy spadał?'],
      ['mine_test_2', 'Gdzie zginął i jak trafił do Szybu numer cztery?'],
      ['mine_test_3', 'Skąd krew Zięby na kluczu?'],
      ['mine_test_4', 'Co naprawdę stało się w Starych Zrobach w 1962 roku?'],
      ['mine_test_5', 'Kto poprawił grafik i kto kupuje rdzenie solne?'],
      ['mine_test_7', 'Gdzie był Wiktor pięć godzin przed śmiercią?'],
      ['mine_test_6', 'Co jest na taśmie z Hali Pomp?'],
    ],
    ready: 'Mam zegarek, taśmę i jedenaście nazwisk. U dyrektora wciąż świeci się lampa.',
    done: 'Sprawa zamknięta. Woda w studniach dalej jest słona, ale teraz wiadomo dlaczego.',
  },
  capital: {
    intro:
      'Burmistrz Kowal wezwał mnie, bo przeczytał raport, którego gmina nie chciała. Ktoś pisze do niego listy z pogróżkami, do wyborów został tydzień, a on rozmawia tylko przy odkręconym kranie.',
    parts: [
      [
        { t: 'cap_test_1', text: 'Podsłuch siedział w popielniczce i nie miał baterii, tylko okruch soli. Wszystko, co Kowal mówił do szumu, szło rurami prosto do cudzego notesu.' },
        { t: 'cap_test_2', text: 'Drugi taki sam znalazłem u Radeckiego. Główny podejrzany też jest ofiarą, a ktoś po drugiej stronie prawie się śmiał, kiedy ćwiczył przemówienie na psie.' },
        { t: 'cap_test_3', text: 'Za Kowalem chodzi Kamil, na którego mówią Sowa. Zawsze czternaście kroków z tyłu. Fotografuje i wstydzi się tego.' },
      ],
      [
        { t: 'cap_test_4', text: 'Zdjęcia są dla Niny. Córka burmistrza żyje, w chatce nad Jeziorem Północnym, i martwi się, że ojciec schudł.' },
        { t: 'cap_test_5', text: 'Trzy lata temu w wołgę, którą jechała, uderzyła solarka. Nina prosiła przez radio o pomoc, a dyżurny jedenaście minut odpowiadał regulaminem. Potem rzucił słuchawki i pobiegł. To był Kamil.' },
        { f: 'kowal_knows_nina', text: 'Powiedziałem Kowalowi, że Nina żyje. Zapytał, czy ma buty na zimę.' },
        { f: 'kowal_has_hope', not: 'kowal_knows_nina', text: 'Kowalowi powiedziałem tylko, żeby w czwartek kupił dwie torebki kasztanów. Nie pytał dlaczego.' },
        { f: 'helena_knows_nina', text: 'Helena też już wie. To ona uczyła ją grać.' },
      ],
      [
        { t: 'cap_test_6', text: 'W 1981 roku Kowal podpisał dekret o studniach i dostał za to jedno nazwisko do skreślenia. Nie boi się przegranej, tylko tego, że ktoś przeczyta załącznik na głos.' },
        { t: 'cap_test_8', text: 'Pozycja siedemnasta na liście to ojciec Mai. Zecer, który tłumaczył urzędnikowi, dlaczego nie sprzedaje się studni.' },
        { f: 'maja_told_father', text: 'Powiedziałem jej o tym wprost. Do rana składaliśmy razem trzydzieści jeden nazwisk.' },
        { f: 'maja_hid_father', not: 'maja_told_father', text: 'Skłamałem Mai, że na liście nie ma nic pewnego. Zauważyła, że trzymam rękę na kieszeni.' },
        { f: 'maja_close', text: 'O świcie trzymaliśmy się za ręce, całe w farbie. Dopiła kawę i nawet nie zauważyła kiedy.' },
        { f: 'maja_friend', not: 'maja_close', text: 'Mam w tym mieście przyjaciółkę. Podobno na piśmie.' },
      ],
      [
        { t: 'cap_test_7', text: '„Halit”, dawniej Obiekt 04, chce w noc wyborczą dolać do wodociągu klarówki. O dwudziestej trzeciej wszyscy nastawią wodę na herbatę, a w poniedziałek nikt nie będzie pamiętał ostatnich sześciu lat.' },
        { t: 'cap_test_9', text: 'Listy pisała Helena, najstarsza przyjaciółka Kowala. Woli go zhańbić, niż pozwolić, żeby „Halit” go zabił. Trzy lata temu to ona prowadziła wołgę.' },
        { t: 'cap_test_9', not: 'helena_knows_nina', text: 'Do dziś myśli, że Nina nie żyje.' },
        { t: 'cap_test_10', text: 'Pod numerem trzydziestym drugim stała Helena. Kowal ją skreślił i nigdy jej o tym nie powiedział. Od sześciu lat ratują się nawzajem i oboje milczą.' },
        { f: 'helena_read_32', text: 'Dałem jej to przeczytać. Długo nie przewracała strony.' },
      ],
    ],
    open: [
      ['cap_test_1', 'Jak podsłuchują gabinet, w którym nie ma ani jednego przewodu?'],
      ['cap_test_2', 'Czy to naprawdę Radecki?'],
      ['cap_test_3', 'Kto chodzi czternaście kroków za burmistrzem?'],
      ['cap_test_4', 'Dla kogo są te fotografie?'],
      ['cap_test_5', 'Co wydarzyło się na czternastym kilometrze w 1984 roku?'],
      ['cap_test_6', 'Co Kowal podpisał w 1981 roku?'],
      ['cap_test_7', 'Za co „Halit” płaci obu kampaniom naraz?'],
      ['cap_test_8', 'Czyje nazwisko stoi na pozycji siedemnastej?'],
      ['cap_test_9', 'Kto pisze listy na tej samej maszynie co pożegnanie Niny?'],
      ['cap_test_10', 'Kogo skreślono na pozycji trzydziestej drugiej?'],
    ],
    ready: 'Mam jedyny papier, który może to odwrócić, i dwoje ludzi, którzy boją się ze sobą porozmawiać. Czekają na tarasie Ratusza.',
    done: 'Kran w gabinecie jest zakręcony. Wpisałem to do protokołu jako najważniejszy pomiar tej delegacji.',
  },
};

/** Notatnik dla podanej historii; `finished` podaje `isStoryFinished`. */
export function storyRecap(story: StorylineId, s: State, finished: boolean): StoryRecap {
  const r = RECAPS[story];
  const solved = new Set(s.solvedTestimonies);
  const seen = (l: Line): boolean => (!l.t || solved.has(l.t)) && (!l.f || !!s.flags[l.f]) && !(l.not && s.flags[l.not]);
  const paragraphs = [r.intro];
  for (const part of r.parts) {
    const text = part.filter(seen).map((l) => l.text).join(' ');
    if (text) paragraphs.push(text);
  }
  const given = story === 'main' ? givenThings(s.flags) : '';
  if (given) paragraphs.push(given);
  const next = r.open.find(([t]) => !solved.has(t));
  return { paragraphs, closing: finished ? r.done : next ? `Nadal nie wiem: ${next[1].charAt(0).toLowerCase()}${next[1].slice(1)}` : r.ready };
}
