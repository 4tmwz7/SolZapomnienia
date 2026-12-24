import type { NpcId, StorylineId } from '../types/game';

/**
 * Więzi z postaciami: Historia I (Dolina / Stary Przypław)
 * i Historia II (Kopalnia S-47 / Osada Szyb-7).
 * Po trzy sceny osobiste na postać, odblokowywane kolejno wraz z postępem śledztwa.
 * Zasady jak w narracji głównej: polszczyzna 1987, konkret zmysłowy, niedopowiedzenie.
 */

export interface BondChoice {
  label: string;
  reply: string;
  /** Zmiana poziomu zaufania (+1 lub +2, albo 0 dla dystansu). */
  trustDelta: number;
  /** Osobista refleksja narratora po tej odpowiedzi. */
  narratorThought: string;
}

export interface BondScene {
  id: string;
  /** Etap więzi 1, 2 lub 3 (odblokowywany kolejno w miarę postępu śledztwa). */
  stage: 1 | 2 | 3;
  title: string;
  locationLabel: string;
  /** Minimalna liczba złożonych zeznań w danej kampanii (0, 3, 6 itp.), żeby scena była gotowa. */
  minTestimonies: number;
  /** Zeznanie, bez którego scena zdradzałaby zwrot fabuły. */
  requiresTestimony?: string;
  openingLines: string[];
  choices: [BondChoice, BondChoice, BondChoice];
}

export interface CharacterBondProfile {
  npcId: NpcId | (string & {}); // NpcId (dla Historii I i II) lub ID postaci ze Stolicy
  storyline: StorylineId | 'capital';
  name: string;
  role: string;
  tagline: string;
  /** Co postać skrywa i dlaczego graczowi na niej zależy. */
  portraitColor: string;
  scenes: [BondScene, BondScene, BondScene];
}

export const CHARACTER_BONDS: CharacterBondProfile[] = [
  /* ================================================================ */
  /* HISTORIA I — DOLINA                                               */
  /* ================================================================ */
  {
    npcId: 'tomasz',
    storyline: 'main',
    name: 'Brat Tomasz',
    role: 'Mieszkaniec domu Wójcików w sieni z solą',
    tagline: 'Zdejmuje buty z twoich nóg, zanim zapyta, po co wróciłeś.',
    portraitColor: '#c9a86a',
    scenes: [
      {
        id: 'bond_tomasz_1',
        stage: 1,
        title: 'Cukier w kieszeni',
        locationLabel: 'Kuchnia w domu matki, Stary Przypław',
        minTestimonies: 0,
        openingLines: [
          'Na ceracie dwie szklanki w metalowych koszyczkach. Tomasz słodzi obie, choć o nic nie pytał.',
          '— Trzy łyżeczki. Zawsze trzy. A potem mówiłeś, że to ja wyjadam z cukiernicy. — Stawia łyżeczkę na spodku. — Bo wyjadałem. Kostki. Nosiłem w kieszeni spodni, aż się lepiły do podszewki. Matka prała i wołała, że w bali ma syrop.',
          '— Pamiętasz łóżko pod oknem? Zimą cegła z pieca w ręczniku, w nogach. Ty zawsze zabierałeś ją na swoją stronę.',
          'Obraca szklankę o ćwierć obrotu, uchem od siebie. Czeka, czy coś powiesz.',
        ],
        choices: [
          {
            label: '„Pamiętam, że w nocy przesuwałem ci cegłę z powrotem.”',
            reply:
              '— Przesuwałeś… — Tomasz długo patrzy w szklankę. — Ja myślałem, że to matka. Że wstaje i poprawia. Całe życie myślałem, że to ona o mnie pamięta w nocy, a to byłeś ty. Zdejmij płaszcz, bracie. Posiedzisz. Wiadro przyjdzie dopiero po trzeciej, mamy czas.',
            trustDelta: 2,
            narratorThought:
              'Nie wiem, czy naprawdę przesuwałem tę cegłę. Chciałem, żeby tak było, i chyba to wystarczyło nam obu.',
          },
          {
            label: '„Ja tego nie pamiętam. Opowiedz mi.”',
            reply:
              '— Nie pamiętasz? — Nie ma w tym pretensji, tylko zdziwienie. — No to siadaj. Ojciec smarował klucze od śluzy olejem lnianym, na gazecie. My robiliśmy z marginesów łódki i puszczaliśmy w bali. Twoje zawsze tonęły, bo pisałeś na nich nazwiska kopiowym ołówkiem. Mówiłem: ciężkie. A ty: muszą wiedzieć, czyje są.',
            trustDelta: 1,
            narratorThought:
              'Pożyczam od niego własne dzieciństwo, kawałek po kawałku. Łódka z nazwiskiem. Może stąd to całe mierzenie wody.',
          },
          {
            label: '„Nie mam dziś czasu na wspomnienia. Potrzebuję dokumentów.”',
            reply:
              '— W puszce po herbacie. — Wstaje, nie dopija. — Tylko buty zdejmij, bo sól nosisz. Kiedyś też tak mówiłeś: nie mam czasu. Stałeś na progu z walizką z dermy, klamra ci się nie domykała. Ja tę klamrę potem długo słyszałem.',
            trustDelta: 0,
            narratorThought:
              'Puszka stoi tam, gdzie mówił. Jego szklanka stygnie, a ja czytam papiery odwrócony plecami.',
          },
        ],
      },
      {
        id: 'bond_tomasz_2',
        stage: 2,
        title: 'Listopad, który nie mija',
        locationLabel: 'Sień domu matki, po drugiej w nocy',
        minTestimonies: 4,
        openingLines: [
          'Tomasz siedzi na ławce w swetrze założonym na lewą stronę. Nie zapalił światła. Na kolanach trzyma kalendarz z kiosku „Ruchu”.',
          '— Który to rok? Tylko nie śmiej się.',
          '— Bo tu mam siedemdziesiąty dziewiąty i kartka nie chce się zerwać. Czternasty listopada. Ciągnę, a ona trzyma.',
          '— Byli tacy w rękawiczkach. Pytali o dzwon. Mówili: panie Wójcik, pod ziemią nie ma dzwonów, proszę wypić solankę i przestanie pan słyszeć.',
          '— Wypiłem raz. Potem nie umiałem sobie przypomnieć bramy sprzed zalania. A to była jedyna brama, którą lubiłem.',
          'Kalendarz drży mu na kolanach. Za oknem woda stoi o palec wyżej niż wieczorem.',
        ],
        choices: [
          {
            label: '„Opowiedz mi o tej bramie. Całą. Ja zapamiętam, żebyś nie musiał sam.”',
            reply:
              '— Zielona. Farba łaziła płatami, pod spodem była jeszcze brązowa. Skrzypiała w połowie, nie na początku, więc jak się otwierało powoli, to matka nie słyszała. Na słupku ojciec wyciął trzy kreski: ty, ja i jedna na zapas. — Zamyka oczy. — Masz? Trzymaj. Jak mi ją znów zabiorą, przyjdziesz i mi powiesz, że była zielona.',
            trustDelta: 2,
            narratorThought:
              'Zapisuję w zeszycie między odczytami wodowskazu: brama zielona, pod spodem brązowa, skrzypi w połowie. To najważniejszy pomiar, jaki zrobiłem od przyjazdu.',
          },
          {
            label: '„Jest listopad osiemdziesiątego siódmego, Tomek. Osiem lat później.”',
            reply:
              'Długo liczy na palcach. Dochodzi do ośmiu i zaczyna od nowa. — Osiem. To gdzie ja byłem osiem lat? — Nie czeka na odpowiedź. — Nie, nie mów. Ty masz taką twarz, jakbyś wiedział. Powiesz, jak będę siedział prościej. — Odkłada kalendarz kartką do dołu. — Ale dobrze, że nie kłamiesz. Tamci w rękawiczkach też zawsze wiedzieli, który jest rok, i każdemu podawali inny.',
            trustDelta: 1,
            narratorThought:
              'Prawda nie przyniosła mu ulgi. Ale przestał szarpać kartkę, a to coś.',
          },
          {
            label: '„Masz gorączkę. Połóż się, rano będzie lepiej.”',
            reply:
              '— Rano. — Uśmiecha się kącikiem ust. — W Brzezinie też tak mówili. Rano będzie lepiej, rano doktor, rano rodzina. Rodziny z Nowego Brzegu nie wpuszczali. — Wstaje i idzie ku izbie, po drodze poprawia wiadro. — Dobranoc. Nie zamykaj na haczyk.',
            trustDelta: 0,
            narratorThought:
              'Powiedziałem to, co się mówi, kiedy człowiek boi się słuchać dalej. Sweter na lewą stronę zostaje mi przed oczami do świtu.',
          },
        ],
      },
      {
        id: 'bond_tomasz_3',
        stage: 3,
        title: 'Ostatnia herbata w sieni',
        locationLabel: 'Sień domu matki, godzina wiadra',
        minTestimonies: 10,
        requiresTestimony: 'test_14',
        openingLines: [
          'Wiadro stoi pod ławką. Jest po trzeciej, a nikt nie stuka. Tomasz zaparzył herbatę w imbryku, którego używano tylko na imieniny.',
          '— Ja już wiem. Nie musisz układać zdania. Widziałem, jak je układasz od progu.',
          '— Echo, tak? Ktoś mnie nagrał i wypuścił. Śmieszne. Zawsze chciałem, żeby mnie puścili w radiu.',
          '— Tylko jedno mnie męczy. Te kostki cukru, łódki, brama. To moje czy z taśmy?',
          'Para z dwóch szklanek. Tylko nad jedną osiada na szybie.',
        ],
        choices: [
          {
            label: '„Twoje. Taśma nie wiedziała, z której strony łóżka leżała cegła.”',
            reply:
              '— Po twojej. — Śmieje się, pierwszy raz naprawdę, aż musi otrzeć oczy rękawem. — No to jestem. Choćby na tyle. Słuchaj, jak przyjdzie pora, nie wołaj mnie. Ja od wołania zostaję. Posiedź, aż herbata wystygnie, a potem otwórz drzwi na podwórze. Na oścież. Nie bój się, że naleci zimna.',
            trustDelta: 2,
            narratorThought:
              'Siedzimy, aż szklanki robią się letnie. Otwieram drzwi. Kiedy się odwracam, na ławce jest wgniecenie i ciepło, i długo nie mam siły na nim usiąść.',
          },
          {
            label: '„Zostań jeszcze. Nie jestem gotów.”',
            reply:
              '— Nikt nie jest. Ja w siedemdziesiątym dziewiątym też nie byłem, a zapowiedziałem się z tygodniowym wyprzedzeniem, jak hydraulik. — Kładzie dłoń na ceracie obok twojej, nie dotyka. — Dobrze. Do ostatniej kartki. Ale nie dla mnie tu będziesz wracał. Masz żyć gdzie indziej niż w sieni. Obiecaj mi mieszkanie z kaloryferem.',
            trustDelta: 1,
            narratorThought:
              'Obiecuję kaloryfer. To najgłupsza i najtrudniejsza obietnica, jaką komukolwiek złożyłem.',
          },
          {
            label: '„Jesteś zapisem. Mojego brata nie ma od ośmiu lat.”',
            reply:
              'Kiwa głową długo, grzecznie, jak w urzędzie. — No tak. Masz rację, ty od pomiarów jesteś. — Wylewa jedną herbatę do zlewu i płucze szklankę dwa razy. — To zapis ci powie jeszcze jedno, bo mój brat by chciał: nie siedź tu po ciemku sam. To niezdrowe. Idź do ludzi.',
            trustDelta: 0,
            narratorThought:
              'Zapis umył po sobie szklankę. Stoję z prawdą w ręku i nie wiem, gdzie ją odłożyć.',
          },
        ],
      },
    ],
  },

  {
    npcId: 'jozef',
    storyline: 'main',
    name: 'Przewoźnik Józef',
    role: 'Przewoźnik na zalanej grobli',
    tagline: 'Zna wszystkie nazwiska w dolinie. Od czterdziestu lat boi się jednego imienia.',
    portraitColor: '#b5793a',
    scenes: [
      {
        id: 'bond_jozef_1',
        stage: 1,
        title: 'Paprykarz na dwóch',
        locationLabel: 'Pomost przy grobli, po zmroku',
        minTestimonies: 0,
        openingLines: [
          'Lampa naftowa na pachołku. Józef otwiera puszkę paprykarza szczecińskiego scyzorykiem, bo kluczyk się urwał.',
          '— Wójcik nie jadł. Po Wójciku widać. Tu jest chleb, razowy, wczorajszy, więc lepszy.',
          '— Nie, nie dziękować. Kto dziękuje w łodzi, ten potem chce rozmawiać.',
          'Żuje długo. Woda stuka o burtę.',
          '— Miastowi pytają, czy się nie nudzi. Czterdzieści lat ta sama grobla. A ja mówię: grobla ta sama, a woda co noc inna. Wy w tej Warszawie macie tylko jedną ścianę naprzeciwko.',
        ],
        choices: [
          {
            label: 'Jeść w milczeniu i poczekać, aż sam zacznie.',
            reply:
              'Mija kwadrans, może więcej. Józef podsuwa ci drugą pajdę. — Umie Wójcik siedzieć. To rzadkie. — Wyjmuje zza pazuchy zeszyt w ceratowej okładce. — Tu mam wszystkich, których woziłem. Same nazwiska. Kreska, jak wrócili. Niech Wójcik spojrzy, ile bez kreski. Nikomu tego nie pokazywałem, nawet księdzu, bo ksiądz by się zaraz modlił.',
            trustDelta: 2,
            narratorThought:
              'Kartki pachną naftą. Przy wielu nazwiskach nie ma kreski, a przy żadnym imienia. Zamykam zeszyt delikatniej, niż zamykam własne notatki.',
          },
          {
            label: '„A w czterdziestym siódmym też mieliście zeszyt?”',
            reply:
              'Nóż zatrzymuje się nad puszką. — Był inny. Zamókł. — Odkrawa chleb, bardzo równo. — Wójcik jest z tych, co mierzą. Dobrze, niech mierzy. Tylko nie wszystko na raz, bo łódka się przechyla. Kiedyś powiem. Nie przy jedzeniu.',
            trustDelta: 1,
            narratorThought:
              '„Kiedyś” w jego ustach brzmi jak termin, którego sam się boi.',
          },
          {
            label: '„Mam swoje sprawy. Przewieź mnie albo nie.”',
            reply:
              '— Przewiozę. Przewoźnik jest, to wozi. — Zawija chleb w gazetę i chowa do blaszanki. — Nazwisko Wójcik, trasa w jedną stronę, płatne z góry. Siadać na środku.',
            trustDelta: 0,
            narratorThought:
              'Płyniemy bez słowa. Dostałem dokładnie to, o co prosiłem, i zrobiło mi się od tego zimno.',
          },
        ],
      },
      {
        id: 'bond_jozef_2',
        stage: 2,
        title: 'Łódź, która nie zawróciła',
        locationLabel: 'Pomost, noc z gęstą mgłą',
        minTestimonies: 4,
        openingLines: [
          'Józef nie zapalił lampy. Butelka bimbru stoi nietknięta, jakby postawił ją dla kogoś innego.',
          '— Dzisiaj rocznica. Listopad, czterdziesty siódmy. Woda szła tak, że słychać było, jak pękają płoty.',
          '— Miałem w łodzi dziewięcioro. Burta na trzy palce nad wodą. Na dachu u Sobczaków stała Hanka z latarką.',
          '— Krzyknęła: „Józek!”. Nie „przewoźnik”. Józek.',
          '— I ja wiosłowałem dalej.',
          'Długa cisza. Gdzieś w mgle kapie z trzcin.',
          '— Dziewięcioro żyje. Żyli. Niech Wójcik policzy, pan od liczb. Czy to się zgadza?',
        ],
        choices: [
          {
            label: '„Z dziesiątą osobą łódź by zatonęła. Ja to mogę policzyć i podpisać.”',
            reply:
              '— Policzyć. — Józef przełyka ślinę. — Ja to liczyłem co noc. Wychodzi, że by zatonęła, i nic to nie pomaga. — Po chwili: — Ale jeszcze nikt nie powiedział, że podpisze. Ksiądz mówił, że Bóg wybaczył. A Bóg nie zna się na wyporności.',
            trustDelta: 1,
            narratorThought:
              'Rachunek się zgadza. Widzę, że to nigdy nie był rachunek.',
          },
          {
            label: '„Powiedz mi o niej. Nie o tej nocy. O Hance.”',
            reply:
              'Patrzy na ciebie, jakbyś mówił po francusku. Potem długo trze twarz czapką. — Miała szparę między zębami. Gwizdała przez nią na psy. Na odpuście wygrała na strzelnicy lusterko i mówiła, że to ja wygrałem, żeby mi nie było głupio. — Nalewa dwa kieliszki. — Czterdzieści lat mam ją tylko na tym dachu. Cholera. Ona przecież kiedyś schodziła na ziemię.',
            trustDelta: 2,
            narratorThought:
              'Pijemy za dziewczynę, która gwizdała na psy. Przez kwadrans nie stoi na żadnym dachu.',
          },
          {
            label: '„Każdy wtedy ratował, kogo mógł. Nie ma o czym mówić.”',
            reply:
              '— Nie ma. — Zakorkowuje butelkę, choć nic z niej nie ubyło. — Tak samo ludzie we wsi: nie ma o czym. Pakt, nie ma o czym. Woda, nie ma o czym. Aż się uzbierało pół doliny tego, o czym nie ma. Dobranoc, Wójcik. Mgła taka, że nie płynę.',
            trustDelta: 0,
            narratorThought:
              'Chciałem go rozgrzeszyć jednym zdaniem. Odszedł w mgłę z całym ciężarem i z moim zdaniem na wierzchu.',
          },
        ],
      },
      {
        id: 'bond_jozef_3',
        stage: 3,
        title: 'Ostatnia przeprawa Zofii',
        locationLabel: 'Środek rozlewiska, łódź na dryfie',
        minTestimonies: 8,
        openingLines: [
          'Józef wciąga wiosła na pokład i pozwala łodzi stać. Po raz pierwszy, odkąd go znasz, siada na tej samej ławce co pasażer.',
          '— Tu kazała mi się zatrzymać. Twoja matka.',
          '— Miała mąkę w chustce, na zapłatę. Kubek przy sobie. Patrzyła w wodę i pytała, jak jej na imię, a ja wiedziałem i nie powiedziałem. Bo ja imion nie mówię.',
          '— Potem spytała jeszcze: „Józek, czy mój chłopak jadł?”. Swoje zapomniała, a moje pamiętała.',
          '— Stary jestem. Po człowieku zostają gumiaki w sieni i ktoś, kto wie, jak miał na imię. Gumiaki mam.',
        ],
        choices: [
          {
            label: '„Józek. Jadłem. Możesz jej powiedzieć, że jadłem.”',
            reply:
              'Ramiona zaczynają mu chodzić. Płacze jak ktoś, kto nie ma w tym wprawy, z otwartymi ustami. — Powtórz. — Powtarzasz. — No. No to łódź jeszcze nie pusta. — Wyciera nos w rękaw waciaka i wyciąga zeszyt. — Pisz, Wójcik. Przy każdym nazwisku imię, co ci będę dyktował. Zaczniemy od Hanki. Do rana zdążymy przez połowę.',
            trustDelta: 2,
            narratorThought:
              'Piszę kopiowym ołówkiem, śliniąc koniec. Józef dyktuje imiona szeptem, a woda pod nami ani drgnie.',
          },
          {
            label: '„Dlaczego pan jej nie powiedział?”',
            reply:
              '— Bo z imieniem by zawróciła do domu, a w domu umowa. Tak sobie mówiłem. — Długo milczy. — A naprawdę to się bałem, że jak powiem jedno, to Hanka usłyszy, że jednak umiem. — Bierze wiosła. — Teraz Wójcik wie całe. Można mnie nie lubić. Byle na środek nie wstawać.',
            trustDelta: 1,
            narratorThought:
              'Chciałbym być na niego wściekły. Wiosłuje równo, ma siedemdziesiąt lat i odciski po matczynej mące, której nie umiał wydać.',
          },
          {
            label: '„Szkoda, że przez pana nie wróciła.”',
            reply:
              '— Szkoda. — Nie broni się. Zanurza wiosła i pcha, aż trzeszczą dulki. — Czterdzieści lat czekałem, aż ktoś to powie na głos. Myślałem, że ulży. — Przy grobli przytrzymuje łódź bosakiem. — Nie ulżyło. Nazwisko Wójcik, wysiadać.',
            trustDelta: 0,
            narratorThought:
              'Wysiadam na groblę. Za plecami słyszę, jak łódź odbija, i nie odwracam się. Teraz wiem, jak to brzmi.',
          },
        ],
      },
    ],
  },

  {
    npcId: 'irena',
    storyline: 'main',
    name: 'Kinooperatorka Irena',
    role: 'Kinooperatorka w Kinie „Bałtyk” w Nowym Brzegu',
    tagline: 'Ma paszport w szufladzie i ojca na taśmie. Tylko jedno z nich ma termin ważności.',
    portraitColor: '#c46a3a',
    scenes: [
      {
        id: 'bond_irena_1',
        stage: 1,
        title: 'Przerwa na zmianę szpuli',
        locationLabel: 'Kabina projekcyjna Kina „Bałtyk”',
        minTestimonies: 0,
        openingLines: [
          'W kabinie gorąco od lampy. Irena grzeje wodę grzałką w słoiku po ogórkach i nie patrzy, czy się gotuje. Słyszy.',
          '— Neska. Od ciotki z paczki, więc po pół łyżeczki. Niech pan nie robi miny, całą nie dam.',
          '— Na plakacie „Seksmisja”, a taśma nie dojechała. Sala pełna, czternaście osób. Puszczę im Bolka i Lolka i powiem, że to przedfilm.',
          'Nad stołem montażowym pocztówka: prom w Świnoujściu, niebo pomalowane za mocnym błękitem. Rogi ma wytarte od brania do ręki.',
          '— Co się pan gapi. To nie jest eksponat.',
        ],
        choices: [
          {
            label: 'Pomóc przewinąć szpulę i nie pytać o pocztówkę.',
            reply:
              'Pokazuje ci, gdzie położyć kciuk, żeby nie porysować emulsji. Przewijacie w milczeniu dwie części. — Andrzej — mówi nagle, nie podnosząc oczu. — Ystad. Osiemdziesiąty trzeci. Miałam paszport w jedną stronę i bilet, miejsce siedzące, numer sto dwanaście. — Zacina hamulec. — Dobrze pan trzyma. On zawsze za mocno.',
            trustDelta: 2,
            narratorThought:
              'Sto dwanaście. Po czterech latach pamięta numer miejsca, na którym nie usiadła.',
          },
          {
            label: '„Od kogo ta kartka z promem?”',
            reply:
              '— Od jednego, co umiał się pakować w jedną noc. — Zdejmuje grzałkę, woda chlapie na blat. — Pisze, że tam kawa na wagę i że wypożycza się kasety. Kasety! Jakby to było kino. — Obraca pocztówkę tyłem do ściany, po chwili przodem. — Niech pan pije, stygnie.',
            trustDelta: 1,
            narratorThought:
              'Złości się na kasety, bo łatwiej niż na niego.',
          },
          {
            label: '„Nie mam czasu na seans. Interesuje mnie taśma z czterdziestego siódmego.”',
            reply:
              '— Wszystkich interesuje taśma. Milicję, księdza, pana z wydziału kultury. — Zakręca słoik z neską. — Seans o osiemnastej, bilet ulgowy za legitymację. Usiądzie pan z tyłu, obejrzy i pójdzie, jak człowiek.',
            trustDelta: 0,
            narratorThought:
              'Kubek, który dla mnie wyjęła, wraca na półkę suchy.',
          },
        ],
      },
      {
        id: 'bond_irena_2',
        stage: 2,
        title: 'Taśmy, których nikt nie chce',
        locationLabel: 'Magazyn filmów pod sceną',
        minTestimonies: 4,
        openingLines: [
          'Regały z blaszanymi pudłami. Kroniki, instruktaże BHP, „Jak kisić kapustę w warunkach spółdzielni”. Pachnie octem, bo stare taśmy kwaśnieją.',
          '— To wszystko ma iść na przemiał. Odzysk srebra. Przyjdzie pan z kwitem i zabierze na wagę.',
          '— A ja podpisuję, że zniszczone, i nie niszczę. Czwarty rok.',
          'Wyjmuje pudełko bez numeru. W środku urywek: człowiek w kaszkiecie kręci korbą kamery przed zakrystią. W szybie odbija się jego twarz.',
          '— Ryszard Malec, operator. W kartotece „B”: wyjechał. — Trzyma klatkę pod żarówką. — Tata nigdzie nie wyjechał bez kapci. Kapcie zostały.',
          '— I co pan powie? Że to nie on? Śmiało. Matka mówiła, że to nie on, i umarła w to nie wierząc.',
        ],
        choices: [
          {
            label: '„Ma pani jego brodę. Widać nawet w odbiciu.”',
            reply:
              'Dotyka podbródka, jakby sprawdzała, czy jeszcze tam jest. — Nikt, kto go znał, mi tego nie powiedział. Bali się powiedzieć, że w ogóle go znali. — Siada na skrzyni. — Dlatego nie wsiadłam. Andrzej stał na trapie i machał biletami, a ja sobie pomyślałam: jak wyjadę, to będzie dwóch w kartotece „B” i nikt nie będzie puszczał taty. Głupie? Niech pan nie odpowiada. Wiem, że głupie, i zrobiłabym to drugi raz.',
            trustDelta: 2,
            narratorThought:
              'Wybrała ojca długiego na trzydzieści klatek zamiast żywego mężczyzny. Nie mnie to oceniać. Ja też wróciłem tu z delegacją zamiast z powodem.',
          },
          {
            label: '„Czemu nikt tego nie chce oglądać?”',
            reply:
              '— Bo ludzie przychodzą do kina, żeby było gdzie indziej. A tu jest tu. Pan widzi swoją babkę, jak się uśmiecha do kamery, a pięć minut później oddaje wnuka rzece. — Zamyka pudełko. — Raz puściłam pół. Sołtysowa wyszła i potem tydzień nie kupowała u nas biletów dla dzieci. Od tej pory puszczam nocą, sobie.',
            trustDelta: 1,
            narratorThought:
              'Kino z jedną widzką. Pewnie zna te twarze lepiej niż ich własne rodziny.',
          },
          {
            label: '„Trzymając to, naraża się pani. Lepiej oddać na przemiał.”',
            reply:
              '— Lepiej. — Śmieje się krótko. — Lepiej było wsiąść na prom. Lepiej było skończyć technikum ekonomiczne. Pan mi będzie mówił, co lepiej, z tym zeszytem pełnym wody? — Wsuwa pudełko głęboko za kapustę. — Nic pan nie widział. To akurat umiecie.',
            trustDelta: 0,
            narratorThought:
              'Mówiłem z troski. Usłyszała to samo, co słyszy od wszystkich od czwartej klasy.',
          },
        ],
      },
      {
        id: 'bond_irena_3',
        stage: 3,
        title: 'Obietnica na ostatniej klatce',
        locationLabel: 'Pusta sala Kina „Bałtyk”, po ostatnim seansie',
        minTestimonies: 8,
        openingLines: [
          'Siedzi w trzecim rzędzie, fotel obok ma odchylony dla ciebie. Projektor idzie bez operatora, pierwszy raz, odkąd tu zaglądasz.',
          '— Skleiłam wszystko. Od ojca z korbą do kobiety przy oknie. Dwanaście minut czterdzieści.',
          '— Przyszedł list z Ystad. Zaproszenie, z pieczątką. Ważne do końca roku.',
          '— I mam warunek. Jak pan będzie z tą prawdą wracał do miasta, to nie w szufladzie i nie w przypisie. Jego nazwisko ma być. Ryszard Malec, nakręcił.',
          '— Obiecuje pan czy kombinuje?',
        ],
        choices: [
          {
            label: '„Obiecuję. A pani obieca, że nie będzie pani pilnować tej szpuli do śmierci.”',
            reply:
              '— O, pan się targuje. — Długo patrzy w ekran, na kaszkiet w szybie. — Dobrze. Kopia dla pana, oryginał dla mnie, a w styczniu… nie wiem. Może popłynę zobaczyć te kasety. Na tydzień. — Kładzie ci głowę na ramieniu, na krótko, do cięcia. — Jak nie wrócę, to kapcie zostawiam. Żeby pan nie pisał, że wyjechałam.',
            trustDelta: 2,
            narratorThought:
              'Na ekranie jej ojciec przestaje kręcić korbą i opuszcza kamerę. Wiem, że to tylko koniec szpuli. Ona też wie i płacze mimo to.',
          },
          {
            label: '„Obiecuję. Nazwisko będzie pierwsze, przed moim.”',
            reply:
              'Wyciąga rękę i ściska twoją po urzędowemu, mocno, trzy razy. — Świadków nie ma, ale sala słyszała. — Z kieszeni fartucha wyjmuje kluczyk na sznurowadle. — Magazyn. Gdyby po mnie przyszli, pan wie, która półka. Za kapustą.',
            trustDelta: 1,
            narratorThought:
              'Sznurowadło jest jeszcze ciepłe. Wieszam je na szyi, pod koszulą, jak dzieciak klucz od mieszkania.',
          },
          {
            label: '„Nie mogę obiecać. Nie wiem, co mi pozwolą zapisać.”',
            reply:
              '— Uczciwie. — Odwraca się do ekranu. — On też pewnie nie wiedział, co mu pozwolą nakręcić, i nakręcił. — Fotel obok zamyka się z trzaskiem, kiedy wstajesz. — Światło przy drzwiach po lewej. Niech pan zgasi.',
            trustDelta: 0,
            narratorThought:
              'Gaszę. W ciemności słychać tylko, jak wolny koniec taśmy bije o szpulę, raz za razem, i nikt go nie zatrzymuje.',
          },
        ],
      },
    ],
  },

  {
    npcId: 'archiwista',
    storyline: 'main',
    name: 'Doktor Krystyna',
    role: 'Główny Archiwista Obiektu 04',
    tagline: 'Układa cudze zeznania w porządku alfabetycznym, żeby nie trafić na własne pismo.',
    portraitColor: '#b8c4b0',
    scenes: [
      {
        id: 'bond_archiwista_1',
        stage: 1,
        title: 'Rękawiczki do prania',
        locationLabel: 'Archiwum Obiektu 04, pokój za regałami',
        minTestimonies: 0,
        openingLines: [
          'W miednicy moczą się białe bawełniane rękawiczki, pięć par. Krystyna bez nich ma dłonie czerwone i popękane do krwi.',
          '— Proszę siadać. Krzesło jest inwentarzowe, numer dwieście siedem, więc ostrożnie.',
          '— Kanapka ze smalcem. Ogórek. Jem tu od ilu lat, niech pan zgadnie. Nie, proszę nie zgadywać, w aktach są trzy różne liczby.',
          '— Trzydziesty listopada mam termin na spis zdawczy. Komu zdaję, nikt nie napisał.',
          'Dmucha na palce. Na blacie tubka kremu, wyciśnięta do ostatniego zagięcia.',
        ],
        choices: [
          {
            label: 'Wyżąć rękawiczki i rozwiesić je na rurze od grzejnika.',
            reply:
              'Patrzy, jak rozprostowujesz każdy palec. — Nie trzeba. — Nie przerywa ci jednak. Przy trzeciej parze mówi cicho: — W domu nikt nie pyta, czemu mam takie ręce. Córka myśli, że od prania. Mówię, że pracuję w bibliotece instytutowej. — Podsuwa ci pół kanapki. — Pan jest pierwszą osobą w tym roku, która coś tu zrobiła i nie pokwitowała.',
            trustDelta: 2,
            narratorThought:
              'Rękawiczki parują na rurze jak małe dłonie. Ma córkę. W aktach, które czytałem, nie ma po niej śladu i chyba o to jej chodzi.',
          },
          {
            label: '„Dlaczego pani nie odejdzie z tej pracy?”',
            reply:
              '— A dokąd? Archiwista z klauzulą nie dostaje paszportu ani posady w bibliotece gminnej. — Zakręca pustą tubkę. — I jest mieszkanie służbowe, drugie piętro, ciepła woda codziennie. Człowiek się przyzwyczaja. To bardzo niepokojące, do czego człowiek się przyzwyczaja przy ciepłej wodzie.',
            trustDelta: 1,
            narratorThought:
              'Zna dokładną cenę swojego milczenia: dwa pokoje z kuchnią. Nie udaje, że to więcej.',
          },
          {
            label: '„Szkoda czasu. Gdzie są teczki z czterdziestego siódmego?”',
            reply:
              '— Regał czwarty, sygnatury od jednego do sześćdziesięciu. Rękawiczki w szufladzie. — Odkłada kanapkę i wstaje, znów urzędowa od kołnierzyka po kapcie. — Wpisze się pan do księgi udostępnień. Godzina wejścia, godzina wyjścia, cel wizyty.',
            trustDelta: 0,
            narratorThought:
              'W rubryce „cel” piszę: ustalenie faktów. Stawia obok parafkę, nie czytając.',
          },
        ],
      },
      {
        id: 'bond_archiwista_2',
        stage: 2,
        title: 'Protokolantka',
        locationLabel: 'Czytelnia bunkra, przy zielonej lampie',
        minTestimonies: 5,
        openingLines: [
          'Na stole maszyna „Łucznik” bez pokrowca. Krystyna wkręca czysty papier i nie pisze.',
          '— Niech pan porówna literę „r” na tej kartce z „r” w protokole z siedemdziesiątego dziewiątego.',
          '— Podskakuje. Obie. To była moja maszyna.',
          '— Byłam młodszym dokumentalistą na zastępstwie. Protokolantka miała anginę. Jedną anginę.',
          '— On mówił o dzwonie i prosił o szklankę zwykłej wody. Dyrektor kazał podać solankę. Ja napisałam: „badany odmawia przyjmowania płynów”. Bo tak podyktował.',
          '— Potem spytał mnie, czy mogę zadzwonić do brata. Tego w protokole nie ma.',
        ],
        choices: [
          {
            label: '„Zadzwoniła pani?”',
            reply:
              'Długo wyrównuje kartkę w wałku. — Poszłam na pocztę po pracy. Zamówiłam międzymiastową, czekałam godzinę czterdzieści. Jak telefonistka powiedziała „łączę”, odwiesiłam słuchawkę. — Zdejmuje okulary. — Bałam się, że nagrywają. Miałam półroczne dziecko. To jest wyjaśnienie, nie usprawiedliwienie, i proszę ich nie mylić, bo ja się przez osiem lat starałam.',
            trustDelta: 1,
            narratorThought:
              'Telefon do mnie czekał godzinę czterdzieści i nie zadzwonił. Próbuję sobie przypomnieć, co wtedy robiłem. Chyba nic ważnego.',
          },
          {
            label: '„Proszę mi powiedzieć, o co jeszcze prosił. Wszystko, czego nie ma w protokole.”',
            reply:
              'Wyjmuje spod blatu zeszyt do nut, szesnastokartkowy. Drobne pismo, daty. — Prosił, żeby mu zapiąć guzik przy mankiecie, bo ręce w pasach. Zapięłam. Pytał, czy mam rodzeństwo. Mówił, że pan słodzi trzy łyżeczki i kłamie, że dwie. — Głos jej siada. — Zapisywałam co wieczór w autobusie, linia sześć. Żeby gdzieś był w całości. Proszę. To nie ma sygnatury, więc nie istnieje, więc może pan wziąć.',
            trustDelta: 2,
            narratorThought:
              'Osiem lat woziła mojego brata w torebce między biletami miesięcznymi. Nie umiem jej dziś wybaczyć. Umiem jej podziękować za guzik.',
          },
          {
            label: '„Pani to napisała. Ma go pani na sumieniu.”',
            reply:
              '— Mam. — Żadnego wahania. Wykręca pustą kartkę z maszyny i chowa do teczki. — Zaprotokołowane. Jeżeli pan przyszedł po to, żeby ktoś to powiedział na głos, to przyznaję się i nie mam nic na swoją obronę. Jeżeli po coś więcej, to archiwum zamykam o szesnastej.',
            trustDelta: 0,
            narratorThought:
              'Przyznała się tak szybko, że nie zdążyłem poczuć nic poza pustką. Ten wyrok wydała na siebie dużo wcześniej.',
          },
        ],
      },
      {
        id: 'bond_archiwista_3',
        stage: 3,
        title: 'Kalka',
        locationLabel: 'Właz wentylacyjny nad bunkrem, świt',
        minTestimonies: 11,
        requiresTestimony: 'test_15',
        openingLines: [
          'Siedzi na betonowym kołnierzu kopuły, w płaszczu narzuconym na fartuch. Bez rękawiczek. Obok siatka na zakupy, w niej trzy opasłe teczki pod główką kapusty.',
          '— Drugie egzemplarze. Robiłam przez kalkę od siedemdziesiątego dziewiątego. Kalka była reglamentowana, kradłam.',
          '— Wczoraj pod blokiem stała szara nyska. Dwóch panów jadło słonecznik.',
          '— Córka ma osiem lat i w czerwcu komunię. Sukienka po kuzynce, skracamy.',
          '— Niech pan powie, co by pan zrobił. Tylko nie jak bohater z lektury.',
        ],
        choices: [
          {
            label: '„Ja wezmę teczki na swoje nazwisko. Pani odprowadzi córkę do kościoła.”',
            reply:
              '— Na swoje. Pan go dopiero co odzyskał i już chce zastawić. — Kręci głową, ale przesuwa siatkę w twoją stronę. — Jedną mi zostawi. Tę z protokołem Wójcika. Tam jest moje „r” i ma być przy nim moje nazwisko. Jak córka dorośnie, dam jej do ręki i powiem, co zrobiłam i co potem. — Wstaje, otrzepuje płaszcz. — Żeby było „potem”, muszę jeszcze trochę pożyć na wolności. Kapustę też oddaję.',
            trustDelta: 2,
            narratorThought:
              'Niosę dwie teczki i kapustę drogą przez mgłę. Ona idzie w drugą stronę na autobus, z gołymi rękami, i pierwszy raz nie chowa ich do kieszeni.',
          },
          {
            label: '„Proszę ujawnić wszystko. Inaczej następni też będą tylko protokołować.”',
            reply:
              '— Ładnie pan mówi. Prawie jak w Wolnej Europie, tylko bez trzasków. — Patrzy długo na szosę. — I ma pan rację, to jest najgorsze. Dobrze. Po świętach. Zawiozę córkę do siostry pod Rzeszów i złożę w prokuraturze z pokwitowaniem, dwa egzemplarze. Jak mnie zamkną, to pan jej będzie przysyłał pomarańcze.',
            trustDelta: 1,
            narratorThought:
              'Namówiłem matkę do odwagi, za którą zapłaci ośmiolatka. Zapisuję sobie: pomarańcze, adres pod Rzeszowem. To już moje.',
          },
          {
            label: '„Niech pani to spali. Żaden papier nie jest wart dziecka.”',
            reply:
              'Waży siatkę w ręku. — To samo powiedziałby dyrektor, tylko mniej serdecznie. — Długo milczy. — Nie spalę. Zakopię u siostry w piwnicy, pod kartoflami. Doczeka lepszego rządu albo mojej śmierci. — Zapina płaszcz pod szyję. — Dziękuję, że pan pomyślał o dziecku. Tu rzadko ktoś myśli o dziecku.',
            trustDelta: 0,
            narratorThought:
              'Kartofle utrzymają tajemnicę do wiosny, może do końca wieku. Chciałem ją chronić i nie wiem, czy nie uciszyłem.',
          },
        ],
      },
    ],
  },

  /* ================================================================ */
  /* HISTORIA II — OSADA SZYB-7 I KOPALNIA S-47                        */
  /* ================================================================ */
  {
    npcId: 'jadwiga',
    storyline: 'case2',
    name: 'Jadwiga Krawczyk',
    role: 'Telefonistka z centralki, wdowa po mierniczym',
    tagline: 'Łączy całą osadę. Jednej rozmowy z niedzieli nie da się już przełączyć.',
    portraitColor: '#a86a5c',
    scenes: [
      {
        id: 'bond_jadwiga_1',
        stage: 1,
        title: 'Dwa talerze',
        locationLabel: 'Kuchnia Krawczyków, Osada Szyb-7',
        minTestimonies: 0,
        openingLines: [
          'Na gazie pyrkocze żur. Jadwiga wyjmuje dwa talerze, patrzy na nie i jeden trzyma w ręku trochę za długo.',
          '— Niech pan zje, bo znowu ugotowałam na dwoje. Cztery kartki na mięso mam, a jeść nie ma komu.',
          '— Kiełbasa zwyczajna. Stałam po nią od piątej. Wiktor mówił, że w kolejce najlepiej słychać, kto we wsi kłamie.',
          '— Ludzie przychodzą i mówią: „trzymaj się”. Czego? Poręczy?',
          'Na parapecie budzik tarczą do ściany. Słychać, że idzie.',
        ],
        choices: [
          {
            label: 'Zjeść cały talerz i poprosić o dolewkę.',
            reply:
              'Dolewa z chochlą wysoko, po gospodarsku, i pierwszy raz siada. — On też brał dwa razy i udawał, że to z grzeczności. — Patrzy, jak jesz, podpierając brodę. — Od pogrzebu nikt tu nie jadł. Siedzą w płaszczach, mówią cicho i wychodzą, jak się zrobi niezręcznie. A pan chlipie. Dobrze. Niech pan chlipie.',
            trustDelta: 2,
            narratorThought:
              'Żur jest przesolony. W tej osadzie nikt przy zdrowych zmysłach nie dosala, więc nie mówię ani słowa i proszę o chleb.',
          },
          {
            label: '„Dlaczego budzik stoi tyłem?”',
            reply:
              '— Bo patrzę. — Nie odwraca go. — O szóstej czterdzieści kończył nocną i szedł siedem minut od bramy. Jak widzę tarczę, to o czterdzieści siedem nasłuchuję furtki. Jak nie widzę, to tylko słyszę, że idzie czas, a który, to mnie nie obchodzi. — Miesza w garnku, choć już nie trzeba.',
            trustDelta: 1,
            narratorThought:
              'Siedem minut od bramy do furtki. Znała jego drogę lepiej niż milicja trasę ciała.',
          },
          {
            label: '„Dziękuję, jadłem. Mam tylko parę pytań służbowych.”',
            reply:
              '— Służbowych. — Odstawia drugi talerz do kredensu, równo na stosik. — To służbowo: Krawczyk Jadwiga, lat trzydzieści dziewięć, łączę od sześciu do czternastej. Pytania proszę na centralce. W kuchni się je.',
            trustDelta: 0,
            narratorThought:
              'Drzwiczki kredensu zamykają się cicho. Właśnie odmówiłem jedynej rzeczy, którą mogła dziś komuś dać.',
          },
        ],
      },
      {
        id: 'bond_jadwiga_2',
        stage: 2,
        title: 'Niedziela po obiedzie',
        locationLabel: 'Centralka kopalniana, nocny dyżur',
        minTestimonies: 3,
        openingLines: [
          'Klapki na tablicy milczą. Jadwiga siedzi ze słuchawkami na szyi i dzierga rękaw, który jest już o wiele za długi.',
          '— W protokole napisali, że wyszedł w niedzielę „w dobrym nastroju”. To ja powiedziałam. Skłamałam.',
          '— Pokłóciliśmy się. O morze. Obiecywał Kołobrzeg od ślubu i zawsze coś: pomiar, strop, sztygar, ryby.',
          '— Brał lornetkę, a ja mu mówię: „Idź, licz te swoje światła. Jak cię kiedyś nie będzie, to nawet nie zauważę”.',
          'Druty stają. Oczko spada i ona go nie łapie.',
          '— Takie zdanie powiedziałam. A on poprawił szalik i mówi: „Wrócę spać”. Ja udawałam, że śpię, o dziesiątej. Żeby poczuł.',
        ],
        choices: [
          {
            label: '„Powiedział, że wróci spać. Do kłótni, na którą ktoś nie ma ochoty wracać, tak się nie mówi.”',
            reply:
              'Powtarza pod nosem: — „Wrócę spać”. — Podnosi oczko końcem druta, za drugim razem trafia. — On miał taki zwyczaj, że spał plecami do mnie i pięty mi podsuwał. Zimne jak śledzie. Jak był zły, to też podsuwał. — Zdejmuje słuchawki z szyi. — Niech pan nikomu nie mówi, że płaczę na dyżurze, bo mi obetną premię.',
            trustDelta: 2,
            narratorThought:
              'Nie odwołałem tego zdania, nikt nie może. Postawiłem obok niego drugie, jego, i teraz będzie miała dwa do słuchania.',
          },
          {
            label: '„Każdy mówi w złości rzeczy, których nie myśli.”',
            reply:
              '— Ja myślałam. Przez minutę, może dwie, naprawdę myślałam: a niech cię nie będzie, będę miała szafę dla siebie. — Patrzy wyzywająco. — I co teraz? Mam szafę. — Wraca do drutów, liczy bezgłośnie. — Ale miło, że pan próbuje. Ksiądz powiedział, że to krzyż.',
            trustDelta: 1,
            narratorThought:
              'Nie chce być usprawiedliwiona. Chce, żeby ktoś przyjął całe zdanie i mimo to siedział dalej. Siedzę.',
          },
          {
            label: '„Ta kłótnia nie ma znaczenia dla śledztwa.”',
            reply:
              '— Dla śledztwa. — Zakłada słuchawki. — Słusznie. Proszę się rozłączyć, rozmowa służbowa zakończona. — Wtyka wtyczkę w pustą dziurkę i czeka na sygnał, którego tam nie może być.',
            trustDelta: 0,
            narratorThought:
              'Dla mnie nie ma. Dla niej to jedyny dowód rzeczowy i będzie go oglądać sama, od szóstej do czternastej i po godzinach.',
          },
        ],
      },
      {
        id: 'bond_jadwiga_3',
        stage: 3,
        title: 'Czy to przynosi ulgę',
        locationLabel: 'Ławka przed domem Krawczyków, pierwszy śnieg',
        minTestimonies: 6,
        requiresTestimony: 'mine_test_6',
        openingLines: [
          'Siedzi w jego waciaku. Na kolanach rozkład jazdy PKP wydany na zeszłą zimę, palec na linijce do Kołobrzegu.',
          '— Wiem już, jak było. Naciągaliście to ze mnie po kawałku i wreszcie mam całe.',
          '— Miało ulżyć. W filmach się płacze, potem muzyka i kobieta myje okna.',
          '— A mnie jest gorzej. Wczoraj myślałam, że spadł, bo gapa. Na gapę można się złościć. A on poszedł. Sam, świadomie, po obcą dziewczynę.',
          '— Niech mi pan powie po ludzku. Było warto wiedzieć?',
        ],
        choices: [
          {
            label: '„Nie wiem. Ale teraz złości się pani na niego, a nie na kogoś wymyślonego.”',
            reply:
              '— Na niego… — Śnieg topnieje na rozkładzie, litery się rozlewają. — No jasne, że się złoszczę. Cymbał. Rycerz w szaliku. O mnie pomyślał choć sekundę? — I po chwili, ciszej: — Pomyślał. Dlatego szedł cicho, żeby nie budzić. Całego go znam, psiakrew. — Ociera twarz mankietem waciaka. — Gorzej mi. Ale to jest moje gorzej, prawdziwe. Na tamtym nie dało się stać.',
            trustDelta: 2,
            narratorThought:
              'Ulga nie przyszła i może nie przyjdzie przed wiosną. Przyszedł jej mąż, cały, z wadami. Siedzimy we trójkę, aż śnieg zasypie ławkę.',
          },
          {
            label: '„Niech pani jedzie nad to morze. Teraz, w listopadzie.”',
            reply:
              '— Sama? Z kanapkami na jajku, jak sierota? — Jednak przesuwa palec do godziny odjazdu. — Dwudziesta pierwsza pięćdziesiąt, z przesiadką. Wezmę dwie miejscówki. Niech się ktoś pieklić będzie, że zajęte. — Patrzy na ciebie z boku. — Pan mnie odwiezie na stację. Nie dalej. Dalej to nasze.',
            trustDelta: 1,
            narratorThought:
              'Pytała o co innego, a ja podałem jej pociąg. Czasem człowiekowi trzeba dać godzinę odjazdu, bo na resztę i tak nie ma odpowiedzi.',
          },
          {
            label: '„Warto. Prawda zawsze jest warta swojej ceny.”',
            reply:
              '— Zawsze. — Składa rozkład na czworo. — Pan to ma wydrukowane na jakiejś tabliczce? Cenę płacę ja, co noc, po lewej stronie łóżka. Pan po zamknięciu sprawy pojedzie i będzie opowiadał, jak było warto. — Wstaje i strzepuje śnieg z waciaka. — Zimno. Idę.',
            trustDelta: 0,
            narratorThought:
              'Powiedziałem coś prawdziwego i zupełnie nieprzydatnego. Jej ślady prowadzą do drzwi, moje zostają przy pustej ławce.',
          },
        ],
      },
    ],
  },

  {
    npcId: 'wanda',
    storyline: 'case2',
    name: 'Dr Wanda Lis',
    role: 'Lekarka punktu opatrunkowego na dole',
    tagline: 'Zszyje każdego w dwanaście minut. Swojej rany pilnuje od dwudziestu pięciu lat, żeby się nie zagoiła.',
    portraitColor: '#7a9a8c',
    scenes: [
      {
        id: 'bond_wanda_1',
        stage: 1,
        title: 'Dwanaście minut',
        locationLabel: 'Punkt opatrunkowy, pod ziemią',
        minTestimonies: 0,
        openingLines: [
          'Czajnik bezprzewodowy to tu fanaberia, więc herbatę parzy w zlewce laboratoryjnej, na maszynce elektrycznej. Zalewa dwie, zanim zdążysz odmówić.',
          '— Niech pan pokaże rękę. Nie, tę drugą. Sól w otarciu, od tego robią się dziury.',
          '— Będzie szczypało. Mówię to wszystkim, żeby mieli zajęcie.',
          'Pochyla się nad twoją dłonią, bokiem, prawym uchem do ciebie. Pracuje szybko, bez czułości i bez jednego zbędnego ruchu.',
          '— Kiedy pan ostatnio spał? I proszę nie mówić „niedawno”, bo wpiszę do karty „nie pamięta”.',
        ],
        choices: [
          {
            label: '„A pani kiedy?”',
            reply:
              'Zatrzymuje się z bandażem w powietrzu. — To jest pytanie spoza grafiku. — Kończy opatrunek, zawiązuje supeł. — We wtorek. Trzy godziny, na kozetce. — Podsuwa ci zlewkę przez szmatkę. — Ludzie tu pytają mnie o zwolnienia. O sen ostatni raz pytała mama, przez telefon, i skłamałam lepiej niż teraz.',
            trustDelta: 2,
            narratorThought:
              'Przez dwie minuty z dwunastu to ona siedziała na miejscu pacjenta. Nie wstała od razu.',
          },
          {
            label: 'Stanąć po prawej stronie, żeby nie musiała się obracać.',
            reply:
              'Zauważa. Przez chwilę waży, czy się obrazić. — Czyta pan karty chorobowe czy po prostu patrzy na ludzi? — Nie czeka na odpowiedź, poprawia taboret nogą. — Większość mówi głośniej. Jakbym była babcią. Niech pan tak stoi. I proszę jutro zmienić opatrunek, nie za tydzień.',
            trustDelta: 1,
            narratorThought:
              'Drobiazg. Przez resztę rozmowy trzyma ramiona niżej o centymetr.',
          },
          {
            label: '„To zwykłe otarcie, szkoda bandaża.”',
            reply:
              '— Bandaż jest mój, przydział kwartalny, i ja decyduję, czego szkoda. — Zaciąga supeł trochę mocniej, niż trzeba. — Następny. A, nie ma następnego. To i tak proszę wyjść, muszę udawać zajętą.',
            trustDelta: 0,
            narratorThought:
              'Ręka boli mnie równo przez całą drogę do wagonika. Zasłużenie.',
          },
        ],
      },
      {
        id: 'bond_wanda_2',
        stage: 2,
        title: 'Trzeci talerz',
        locationLabel: 'Punkt opatrunkowy, nocna zmiana',
        minTestimonies: 4,
        openingLines: [
          'Światło zgaszone, pali się tylko lampka nad biurkiem. Wanda trzyma na kolanach męską czapkę z wytartym daszkiem.',
          '— Niedzielna. Do kopalni w niej nie chodził, więc została.',
          '— Obiecał, że jak wróci z szychty, nauczy mnie gwizdać na źdźble. Sobota. Czekałam na progu z trawą w ręku.',
          '— Do dziś nie umiem. Mogłam się nauczyć od byle kogo na koloniach. Nie chciałam od byle kogo.',
          '— Sześciolatka nie wie, co to beton. Myślałam, że się obraził. Że coś zrobiłam i dlatego mama stawia talerz, a on nie przychodzi.',
        ],
        choices: [
          {
            label: '„To nie był pani grzech. Ani tamten, ani żaden z dzieciństwa.”',
            reply:
              '— Wiem. Mam z psychiatrii czwórkę z plusem. — Gładzi daszek kciukiem. — Wiem to od głowy w dół do, o, tutaj. — Dotyka mostka. — Niżej siedzi gówniara z trawą i pyta, co zepsuła. — Długa pauza. — Ale niech pan to powie jeszcze raz za jakiś czas. Może do niej dojdzie, wolniej przewodzi.',
            trustDelta: 1,
            narratorThought:
              'Diagnozę postawiła sobie dawno i bezbłędnie. Na to akurat nie ma recepty, jest tylko powtarzanie.',
          },
          {
            label: 'Wyjść po źdźbło trawy zasuszonej w sienniku kozetki i zagwizdać. Fałszywie.',
            reply:
              'Ze źdźbła wychodzi dźwięk zdychającej gęsi. Wanda patrzy osłupiała, potem parska tak, że musi zakryć usta. — Jezus Maria, co to było. — Bierze od ciebie trawę, ustawia między kciukami. — Tak? Niżej? — Dmucha. Cisza. Dmucha drugi raz i piszczy. Zastyga z dłońmi przy twarzy i zaczyna płakać, nie odejmując ich od ust.',
            trustDelta: 2,
            narratorThought:
              'Spóźniła się ta lekcja o ćwierć wieku i dał ją kiepski nauczyciel. Czapkę przez cały czas trzymała na kolanach, żeby on słyszał.',
          },
          {
            label: '„Rozumiem, ale muszę wiedzieć, co pani ma na Borowskiego.”',
            reply:
              'Czapka znika w szufladzie. Kluczyk, dwa obroty. — Oczywiście. Do rzeczy. — Głos ma równy jak przy dyktowaniu rozpoznania. — Co mam, to mam. Dostanie pan, kiedy uznam, że nie przehandluje pan tego za święty spokój. Na razie nie uznałam.',
            trustDelta: 0,
            narratorThought:
              'Przez minutę pokazała mi ojca, a ja spytałem o wroga. Szuflada już się dziś nie otworzy.',
          },
        ],
      },
      {
        id: 'bond_wanda_3',
        stage: 3,
        title: 'Strzykawka na tacy',
        locationLabel: 'Punkt opatrunkowy przed przyjazdem prokuratora',
        minTestimonies: 6,
        openingLines: [
          'Autoklaw syczy. Na emaliowanej tacy jedna nabrana strzykawka, bez nalepki.',
          '— O szóstej Borowski przyjdzie na zastrzyk. Ciśnienie mu skacze. Ufa mi, wyobraża pan sobie? Mówi, że mam lekką rękę.',
          '— Serce po pięćdziesiątce, nerwy, śledztwo. Nikt się nie zdziwi.',
          '— Miałam sześć lat, teraz mam trzydzieści jeden i przez cały czas pomiędzy robiłam to jedno. Studia, specjalizacja, ta dziura bez okien.',
          '— Jak go nie zabiję, to po co ja właściwie byłam?',
        ],
        choices: [
          {
            label: '„Była pani po to, żeby Wiktor miał prawdziwą kartę oględzin. I żeby ja miał opatrzoną rękę.”',
            reply:
              '— To są drobiazgi. — Patrzy na tacę. — Trzeci egzemplarz. Palec Nowaka. Poród w windzie w osiemdziesiątym piątym, dziewczynka, nazwali Wanda, idiotyzm. — Mówi coraz wolniej. — Cholera. To się uzbierało za plecami, jak człowiek patrzył gdzie indziej. — Bierze strzykawkę, wyciska całość do zlewu i długo puszcza wodę. — Niech pan zostanie do szóstej. Nie dla niego. Żebym nie była sama, jak będzie mi ufał.',
            trustDelta: 2,
            narratorThought:
              'O szóstej mierzy mu ciśnienie, podaje to, co trzeba, i ani razu nie drży. Potem w kantorku wymiotuje, a ja trzymam jej fartuch.',
          },
          {
            label: '„Jak pani to zrobi, on nigdy nie przeczyta tych nazwisk na głos.”',
            reply:
              'Długo stoi bez ruchu. — To jest nieuczciwy argument, bo dobry. — Zakłada na igłę osłonkę. — Martwy nie przeprosi, martwy nie odsiedzi, martwemu jeszcze wieniec dadzą od zjednoczenia. — Odstawia strzykawkę do kosza z odpadami. — Dobrze. Chcę słyszeć, jak się zacina przy Lisie. Potem się zastanowię, co ze mną.',
            trustDelta: 1,
            narratorThought:
              'Zatrzymała ją obietnica lepszej zemsty. Na dziś wystarczy. O to, co z nią, trzeba będzie jeszcze zawalczyć.',
          },
          {
            label: '„To pani sprawa. Ja nic nie widziałem.”',
            reply:
              '— Nic pan nie widział. — Uśmiecha się samymi ustami. — Piękne zdanie, miejscowe. Sąsiedzi nic nie widzieli, kadry nic nie widziały. — Wylewa zawartość do zlewu gwałtownie, aż chlapie. — Nie zrobię tego, niech się pan nie boi. Nie przez pana. Nie dam temu człowiekowi zrobić z siebie drugiego takiego. Niech pan już idzie.',
            trustDelta: 0,
            narratorThought:
              'Powstrzymała się sama, bo nie miała na kogo liczyć. Znowu. Zamykam za sobą drzwi i słyszę, jak leci woda.',
          },
        ],
      },
    ],
  },

  {
    npcId: 'zieba',
    storyline: 'case2',
    name: 'Sztygar Walenty Zięba',
    role: 'Sztygar oddziałowy Kopalni S-47',
    tagline: 'Woli nosić łatkę mordercy niż złamać słowo dane umarłemu.',
    portraitColor: '#c28a3c',
    scenes: [
      {
        id: 'bond_zieba_1',
        stage: 1,
        title: 'Śniadanie przy tablicy',
        locationLabel: 'Zajezdnia S-47, ławka pod tablicą znaczków',
        minTestimonies: 0,
        openingLines: [
          'Zięba rozwija z gazety chleb ze smalcem i jajko na twardo. Ławka ma cztery miejsca. Trzy są puste, choć ludzie stoją.',
          '— Siada pan? Uprzedzam, że to się odbije na opinii. Trzeci dzień nikt mi soli nie pożyczył. W kopalni soli.',
          '— Na tym haku wisiał jego znaczek. Dwieście dwanaście. Nie pozwalam zdjąć.',
          '— Na ryby chodziliśmy na starorzecze. Od czwartej do dziewiątej ani słowa. Potem on mówił: „Nie bierze”. I do domu. Najlepsze rozmowy w życiu.',
        ],
        choices: [
          {
            label: 'Usiąść obok, tak żeby cała zajezdnia widziała, i wyjąć własne kanapki.',
            reply:
              'Zięba nie patrzy w twoją stronę. Przełamuje jajko i kładzie połowę na twojej gazecie. — Na dole jest zasada: kto z kim jadł, ten tego szuka, jak nie wróci. Nie musi go lubić. Musi szukać. — Żuje. — Pan teraz jadł. To ja pana będę szukał.',
            trustDelta: 2,
            narratorThought:
              'Pół jajka i najpoważniejsza umowa, jaką zawarłem w tej dolinie. Bez pieczątki, przy świadkach, którzy udają, że nie patrzą.',
          },
          {
            label: '„Jakim był wędkarzem?”',
            reply:
              '— Żadnym. — Po raz pierwszy mięknie mu twarz. — Zakładał robaka i przepraszał. Mierzył spławikiem głębokość i notował. Raz złowił szczupaka, trzy kilo, i wypuścił, bo go jeszcze nie zmierzył w wodzie. — Zawija skorupki. — Inżynier. Żeby jego szlag. Z kim ja teraz będę milczał?',
            trustDelta: 1,
            narratorThought:
              'Morderca nie mówi o ofierze „żeby jego szlag” takim głosem. Tego jednak nie da się wpiąć do akt.',
          },
          {
            label: '„Wolę nie siadać. Jest pan w kręgu podejrzeń.”',
            reply:
              '— Jasne. — Nie obraża się, i to jest gorsze. — Krąg to krąg, stać na zewnątrz zdrowiej. Hełm pan ma źle zapięty. Pasek pod brodę, bo jak strop puknie, to głowa poleci w jedną, a hełm w drugą. Mówię służbowo.',
            trustDelta: 0,
            narratorThought:
              'Zapinam pasek. Nawet odsunięty od stołu pilnuje, żeby mi nic nie spadło na łeb.',
          },
        ],
      },
      {
        id: 'bond_zieba_2',
        stage: 2,
        title: 'Słowo pod ziemią',
        locationLabel: 'Komora narzędziowa przy torze',
        minTestimonies: 3,
        openingLines: [
          'Zięba ostrzy siekierę ciesielską, choć stempli nikt dziś nie zamawiał. Na dłoni świeża, różowa szrama.',
          '— Dałem mu słowo tu, gdzie pan stoi. „Walek, dopóki nie zmierzymy wszystkiego”. Powiedziałem: jak grób.',
          '— Człowiek tak gada. Jak grób. Nie myśli.',
          '— Żona się spakowała do siostry. Mówi: ja nie wierzę, żeś to zrobił, ja nie wierzę, żeś taki głupi, żeby milczeć.',
          '— A co ma człowiek, jak mu słowo przestanie ważyć? Emeryturę? Meblościankę?',
        ],
        choices: [
          {
            label: '„Niech pan powie żonie. Jej pan też coś przysięgał, i to wcześniej.”',
            reply:
              'Osełka staje w połowie ostrza. — W kościele. Przy wszystkich. — Długo trze kciukiem szramę. — Cholera jasna, o tym żem nie pomyślał. Że te słowa stoją w kolejce. — Odkłada siekierę na szmatę. — Po szychcie pojadę pekaesem. Kwiatów w listopadzie nie ma. Wezmę pół kilo cytrusów, rzucili w geesie.',
            trustDelta: 2,
            narratorThought:
              'Tydzień trzymał honor jak stempel pod stropem i nie zauważył, że po drugiej stronie też się sypie.',
          },
          {
            label: '„Dotrzymał pan. Ja bym chciał mieć kogoś, kto tak dotrzymuje.”',
            reply:
              'Chrząka, odwraca się do ściany i coś tam poprawia na półce, czego nie trzeba poprawiać. — No. — Po dłuższej chwili: — To niech pan uważa, o co prosi, bo to niewygodne w użyciu. — Zdejmuje z gwoździa mosiężny gwizdek na rzemyku. — Trzy krótkie. Na dole słychać na pół kilometra. Jak pan zagwiżdże, idę, choćbym był w kalesonach.',
            trustDelta: 1,
            narratorThought:
              'Gwizdek pachnie jego kieszenią, tytoniem i karbidem. Chowam go bliżej niż legitymację.',
          },
          {
            label: '„Przez to słowo sprawca miał czas zacierać ślady.”',
            reply:
              '— Miał. — Sprawdza ostrze na paznokciu. — Ja to wiem od niedzieli, nie musi mi pan świecić w oczy. Pan by wypaplał pierwszego dnia i byłby porządek w papierach. Tylko do pana nikt by potem na dole z niczym nie przyszedł. — Wraca do ostrzenia. — Wagonik stoi. Jechać ostrożnie.',
            trustDelta: 0,
            narratorThought:
              'Obaj mamy rację i z tego nic nie wynika. Zgrzyt osełki odprowadza mnie do pierwszej zwrotnicy.',
          },
        ],
      },
      {
        id: 'bond_zieba_3',
        stage: 3,
        title: 'Romek za mnie',
        locationLabel: 'Koniec bocznicy, przy zgaszonych lampach',
        minTestimonies: 6,
        openingLines: [
          '— Niech pan zgasi. Ja zgaszę też. O, teraz można gadać.',
          'Ciemność taka, że nie widzisz własnej dłoni. Słychać, jak odkręca termos.',
          '— Miałem bilet na zabawę. Grał zespół z remizy, dziewczyna w kropki. Romek mówi: idź, odrobisz mi w poniedziałek.',
          '— W poniedziałek nie było komu. Dziewczyna w kropki to moja żona.',
          '— Dzieci mam, bo on zjechał. Każde imieniny, każde święta. Z czego ja się mam cieszyć bez złodziejstwa?',
          '— I teraz będą czytać nazwiska. Stanie jego matka, żywa jeszcze. Ja jej przez dwadzieścia pięć lat węgiel noszę i nic nie mówię.',
        ],
        choices: [
          {
            label: '„On chciał, żeby pan poszedł na tę zabawę. To był prezent, nie pożyczka.”',
            reply:
              'Długo nic. Termos stuka o szynę. — Romek… Romek mówił, że tańczę jak szafa. Że jak ta w kropki to wytrzyma, to żenić się od razu. — Coś między śmiechem a kaszlem. — Wytrzymała. — W ciemności jego ręka znajduje twoje ramię i zostaje. — Niech pan jeszcze nie zapala. Sztygar nie beczy, to się nie może wydać.',
            trustDelta: 2,
            narratorThought:
              'Siedzimy po ciemku, aż herbata w termosie wystygnie. Kiedy zapala lampę, ma umorusaną twarz i patrzy, czy zauważyłem te jasne smugi. Nie zauważyłem.',
          },
          {
            label: '„Niech pan opowie jego matce o tej sobocie. Ma prawo wiedzieć, jaki miał ostatni dzień.”',
            reply:
              '— Że śpiewał w łaźni. Fałszował „Cichą wodę”, do śmiechu. — Milknie. — Tego nikt jej nie powiedział. Przysłali bukiet i zawiadomienie. — Zakręca termos. — Pójdę. W sobotę, z węglem, bo bez węgla nie będę umiał wejść. Jak mnie przepędzi, to przynajmniej będzie miała czym palić.',
            trustDelta: 1,
            narratorThought:
              'Nie wiem, czy mu wybaczy, i nie obiecuję. Ale jutro pewna stara kobieta usłyszy, że jej syn śpiewał.',
          },
          {
            label: '„To był przypadek. Nie ma sensu do tego wracać.”',
            reply:
              '— Przypadek. — Pstryka wyłącznik, światło bije po oczach. — Pan to powie jego matce, ładnie pójdzie. — Wstaje, strzepuje spodnie. — Dobra, pogadaliśmy. Zmiana czeka, a ja nie mam za co siedzieć po próżnicy.',
            trustDelta: 0,
            narratorThought:
              'Zgasił lampę, żeby móc to powiedzieć. Zapalił ją, żeby więcej nie mówić.',
          },
        ],
      },
    ],
  },

  {
    npcId: 'kazimierz',
    storyline: 'case2',
    name: 'Kazimierz Wrona',
    role: 'Górnik ze Starych Zrobów, jedenasty z zamurowanych',
    tagline: 'Dwadzieścia pięć lat liczył dni kredą. Boi się pierwszego, którego nie będzie musiał liczyć.',
    portraitColor: '#9a9486',
    scenes: [
      {
        id: 'bond_kazimierz_1',
        stage: 1,
        title: 'Rozkład dnia',
        locationLabel: 'Stare Zroby, legowisko za chodnikiem z 1962',
        minTestimonies: 0,
        openingLines: [
          'Prycza z desek po materiale wybuchowym, kubek pod ciekiem w stropie, ściana zakreskowana kredą po piątki aż do sklepienia.',
          '— Siadaj, synu. Szósta. O szóstej się myję. Potem gimnastyka, jak w radiu było, pan Hoffman mówił: ramiona w bok.',
          '— Potem czytam gazetę. Tę samą. Znam już, ile ton zebrali w Koszalińskiem.',
          '— Wieczorem odprawa. Mówię każdemu, gdzie jutro robi. Jednemu przodek, drugiemu pompy.',
          'Patrzy na dziesięć hełmów ułożonych w rzędzie pod ścianą.',
          '— Myślisz, że stary zgłupiał. A ja ci powiem: głupieje się, jak się przestanie golić.',
        ],
        choices: [
          {
            label: 'Stanąć obok i zrobić z nim „ramiona w bok”.',
            reply:
              'Liczy głośno do ośmiu, kolana mu trzeszczą. Przy skłonach łapie zadyszkę i siada, uśmiechnięty bez trzech zębów. — Pierwszy raz od sześćdziesiątego drugiego ktoś ćwiczy nierówno ze mną. Samemu to człowiek zawsze równo. — Klepie deskę obok siebie. — Dostaniesz szychtę na jutro: przynieść świeżą gazetę. Byle jaką. Choćby o burakach.',
            trustDelta: 2,
            narratorThought:
              'W kamiennej kieszeni sto metrów pod ziemią robię skłony z człowiekiem wpisanym na beton. Nic sensowniejszego nie zrobiłem od tygodni.',
          },
          {
            label: '„Jak pan to wytrzymał?”',
            reply:
              '— Po kawałku. Całości nie ma co brać, za duża. Bierze się do śniadania. Jak dotrwasz, to do obiadu. — Pokazuje kredę. — Najgorszy był trzeci rok, przestałem słyszeć własny głos i myślałem, że go nie mam. To zacząłem śpiewać. Godzinki, „Czerwony pas”, reklamę PKO. — Drapie się po zaroście. — Na PKO trzymałem się najdłużej.',
            trustDelta: 1,
            narratorThought:
              'Nie opowiada o męstwie. Opowiada o goleniu i reklamie, którą śpiewał stropowi, i to jest chyba to samo.',
          },
          {
            label: '„Te hełmy… pan wie, że im już nie trzeba rozdzielać roboty?”',
            reply:
              'Uśmiech znika. — Wiem, synu. Lepiej od ciebie, bo ja ich układałem. — Poprawia pierwszy hełm, żeby stał równo z resztą. — A komu mam mówić dobranoc, tobie? Ty za godzinę pojedziesz na górę do pierzyny. Ciszej, chłopaki śpią.',
            trustDelta: 0,
            narratorThought:
              'Chciałem sprawdzić, czy wie. Wie. Teraz milczy do ściany, a ja świecę sobie pod nogi i nie mam dokąd z tym światłem.',
          },
        ],
      },
      {
        id: 'bond_kazimierz_2',
        stage: 2,
        title: 'Okno z firanką',
        locationLabel: 'Ujście kanału wentylacyjnego, ciąg świeżego powietrza',
        minTestimonies: 4,
        openingLines: [
          'Leży na plecach pod kratą. Z góry ciągnie zimnem i dymem z czyjegoś pieca.',
          '— Kapustę ktoś gotuje. Poniedziałek będzie albo piątek.',
          '— Żona robiła z kminkiem. Hela. Jak wtedy wyszedłem, to za tą szybą stała nowa firanka. W rzucik.',
          '— On mu kroił chleb. Ten drugi. Mojemu małemu. Grubo kroił, nie żałował.',
          '— Stałem, aż mi nogi zmarzły. I nie wiem do dzisiaj, synu: dobrze żem zrobił, żem nie zapukał, czy żem stchórzył?',
        ],
        choices: [
          {
            label: '„Jedno i drugie. Był pan po roku ciemności i widział grubo krojony chleb.”',
            reply:
              'Długo patrzy w kratę. — Jedno i drugie. Tak można? — Myśli. — Myślałem, że musi wyjść albo święty, albo tchórz, i co rok mi inaczej wychodziło. Na Barbórkę święty, w Zaduszki tchórz. — Ociera oczy, niby od przeciągu. — Jak jedno i drugie, to mogę przestać liczyć. Dobrzeżeś powiedział. Grubo kroił.',
            trustDelta: 2,
            narratorThought:
              'Nie dostał rozgrzeszenia ani wyroku. Dostał pozwolenie, żeby odłożyć wagę, którą dźwigał dwadzieścia cztery lata.',
          },
          {
            label: '„Mogę dowiedzieć się, co z synem. Tylko dowiedzieć.”',
            reply:
              'Zrywa się na łokieć. — Ma trzydzieści lat z kawałkiem. Może sam ma małego. — Kładzie się z powrotem. — Dowiedz się, czy zdrów. Czy pali. Czy umie co w ręku. Do drzwi mu nie pukaj, nie mów, że ojciec siedzi w dziurze i śmierdzi śledziem. To ja sam, jak się ogolę. Jak się w ogóle odważę ogolić na wyjście.',
            trustDelta: 1,
            narratorThought:
              'Zapisuję: Wrona, syn, czy zdrów, czy pali. Najkrótsza kwerenda w mojej karierze i jedyna, której boję się wyniku.',
          },
          {
            label: '„Żona miała prawo ułożyć sobie życie. Dobrze, że pan nie przeszkadzał.”',
            reply:
              '— Miała. Ja jej nie bronię, bronić nie ma przed czym. Wdowa to wdowa, pieczątka jest. — Odwraca się na bok, tyłem. — Tylko mówisz „przeszkadzał”. Jak o wózku na torze. — Po chwili, do ściany: — Idź już, synu. Kapusta mi ucieka.',
            trustDelta: 0,
            narratorThought:
              'Miałem słuszność i użyłem jednego złego słowa. Po dwudziestu pięciu latach człowiek słyszy każde.',
          },
        ],
      },
      {
        id: 'bond_kazimierz_3',
        stage: 3,
        title: 'Obecny',
        locationLabel: 'Ostatni odcinek przed szybem, szósta rano',
        minTestimonies: 6,
        openingLines: [
          'Ogolony do krwi, w jedynej koszuli z kołnierzykiem, za dużej teraz o dwa numery. Stoi dziesięć metrów przed klatką szybową i nie robi następnego kroku.',
          '— Na dole wiem wszystko. Która kropla kiedy spadnie. Gdzie postawić nogę.',
          '— Na górze pewnie tramwaje inne, pieniądze inne. Chleb po ile?',
          '— I ziemia się nie kończy nad głową. To jak się człowiek ma nie przewrócić?',
          '— Wziąłem im kredę. Jak nie dam rady, to zjadę i będę kreskował dalej.',
        ],
        choices: [
          {
            label: '„Niech pan zamknie oczy i weźmie mnie za łokieć. Ja będę mówił, gdzie próg.”',
            reply:
              'Palce zaciskają się mocno, do siniaka. W klatce liczy metry na głos, w połowie gubi rachunek i nie zaczyna od nowa. Na górze drzwi szczękają. Stoi z zaciśniętymi powiekami, a potem mówi: — Wiatr. Ma zapach, psiakrew, mokrymi liśćmi. — Otwiera oczy po trochu, przez palce. Niebo jest szare, listopadowe, najzwyklejsze. — Jakie duże — szepce. — Jakie to wszystko duże. Nie puszczaj jeszcze.',
            trustDelta: 2,
            narratorThought:
              'Nie puszczam. Stoimy przed nadszybiem dwadzieścia minut, pierwsza zmiana obchodzi nas bokiem. Kreda wypada mu z kieszeni i żaden z nas się po nią nie schyla.',
          },
          {
            label: '„Tam czeka ktoś, kto ma dla pana miejsce na ławce przed remizą.”',
            reply:
              '— Walek Zięba przez tyle lat mówił „szczęść Boże” grodzi, słyszałem przez ścianę. Córka Antka. Może i ktoś jeszcze. — Poprawia kołnierzyk. — Na ławkę to ja dojdę. Do ławki jest cel, a niebo to se niech będzie obok. — Robi krok, potem drugi, patrząc wyłącznie pod nogi. — Lampę mi zostaw zapaloną, choć jasno.',
            trustDelta: 1,
            narratorThought:
              'Idzie z zapaloną lampą przez biały dzień, od ławki do ławki. Nikt w osadzie się nie śmieje.',
          },
          {
            label: '„Nie można się chować całe życie. Pora być mężczyzną.”',
            reply:
              'Patrzy na ciebie spokojnie. — Jedenastu poszło tamować solankę i ani jeden nie spytał, czy to pora. — Zapina guzik pod szyją. — Wyjadę, bo obiecałem sobie i im. Nie boś mnie zawstydził, na to za stary jestem. — Wsiada do klatki sam i zatrzaskuje kratę przed tobą. — Następnym kursem.',
            trustDelta: 0,
            narratorThought:
              'Jedzie w górę sam, tak jak siedział. Słyszę linę i myślę, że ktoś powinien był tam trzymać go za łokieć.',
          },
        ],
      },
    ],
  },
];
