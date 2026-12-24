import { MASSIF_CONTEMPLATION } from './massif';
import {
  WATER_LABELS,
  type GameSnapshot,
  type InteriorId,
  type RegionId,
  type WaterLevel,
} from '../types/game';
import { MINE_CONTEMPLATION_SPOTS, MINE_MONOLOGUES } from './mineData';
import { CAPITAL_CONTEMPLATION_SPOTS } from './capitalStory';
import { WILD_CONTEMPLATION } from './wildlands';

/**
 * Wewnętrzny głos bohatera-hydrologa (listopad 1987), monologi lokacji,
 * reakcje na złożone zeznania Kodeksu Zalanych oraz 14 „Chwil Zadumy”.
 */

/* ------------------------------------------------------------------ */
/* Monologi przy pierwszym wejściu do każdego z 20 regionów            */
/* ------------------------------------------------------------------ */

export const REGION_MONOLOGUES: Record<RegionId, string> = {
  stary_przyplaw:
    'Wróciłem tu po latach z delegacją hydrologiczną w kieszeni płaszcza, ale nie dla pomiarów. Stary Przypław wciąż stoi po parapety w wodzie, a w gminnym spisie znowu wpisano nazwisko mojej matki, Zofii — jakby nigdy nie umarła.',
  nowy_brzeg:
    'Nowy Brzeg miał być suchą odpowiedzią na tamtą powódź: betonowy rynek, kino „Bałtyk”, posterunek i jeden autobus PKS dziennie. A jednak nawet tu pachnie mułem znad rozlewiska, a ludzie przy kolejkach przyciszają głos, gdy ktoś wymówi rok czterdziesty siódmy.',
  archipelag_kapliczek:
    'Kapliczki sterczą z wody jak słupy graniczne między tym, co wolno pamiętać, a tym, co zapisano w księgach. Ksiądz Marek mówi, że piąty wers w kronice sam się rozmazuje — boję się, że pod tamtą plamą kryje się imię matki.',
  wiezienie_solne:
    'Mur Zakładu Karnego „Solnik” wyrasta prosto z błota, biały od solnego nalotu aż po drut kolczasty. W tej dolinie zamykano ludzi nie za kradzież węgla, lecz za wymawianie zakazanych imion — muszę sprawdzić, kogo trzymano w celi czternastej.',
  zatopiona_stacja:
    'Szyny wchodzą w brunatną wodę i nie wracają na żaden rozkład jazdy. Na zegarze stacyjnym wciąż wisi godzina, o której w czterdziestym siódmym nie odjechał pociąg — a pod betonem peronu coś bije rytmem dalekich kół.',
  solne_wyrobiska:
    'Za wsią ziemia otwiera się białymi progami soli, suchymi nawet wtedy, gdy całą dolinę dusi deszcz. To stąd górnicy słyszeli śluzę i stąd ojciec przynosił na płaszczu ostry, kredowy pył, który nigdy nie chciał zejść z kołnierza.',
  cmentarzysko_barek:
    'Zardzewiałe kadłuby barek leżą na mieliźnie jak porzucone buty po długim marszu. Dalej stoi Latarnia Rzeczna Leona — świeci w pustą mgłę, jakby wciąż prowadziła do portu kogoś, kto stracił imię w połowie rzeki.',
  dno_rzeki:
    'Więc tak wygląda koryto, kiedy woda wreszcie ustępuje: mokry żwir, ślady kół sprzed czterdziestu lat i ciężka cisza pod stopami. Jeśli gdzieś jeszcze została odpowiedź na to, co stało się z Zofią, leży właśnie tutaj, przy Słonym Źródle.',
  tunel_kolejowy:
    'Ceglany portal „Przypław-Północ” pachnie zimnym smarem i wilgotnym lakiem z nieotwartych worków pocztowych. W głębi stoi samotny wagon z 1947 roku — jakby kolej do dziś czekała na spóźnionego pasażera z naszą umową w teczce.',
  sanatorium_brzezina:
    'Białe werandy Sanatorium „Brzezina” patrzą na zalany las ponad linią mgły, czysto i obojętnie jak karta wypisowa. Ludzie szepczą, że w siedemdziesiątym dziewiątym nie leczono tu płuc, tylko wywabiano z głów pamięć o tym, co widać pod wodą.',
  elektrownia_wodna:
    'Beton „Zapory 47” trzyma całą dolinę za gardło od jesieni czterdziestego siódmego. Pod nogami drży głuchy bas turbin, choć łopatki stoją od lat — jak gdyby sama rzeka nie pogodziła się z rozkazem, który zamknął zasuwy bez syren.',
  las_utopionych:
    'Białe pnie olch stoją w czarnej tafli bez jednego drgnienia, a ich odbicie jest wyraźniejsze od prawdziwego nieba. Łatwo tu uwierzyć, że cały nasz świat ma swoją ciemną, odwróconą kopię ukrytą tuż pod powierzchnią wody.',
  cmentarz_parafialny:
    'Sól zjadła połowę nazwisk z piaskowca, zostawiając na krzyżach same daty z końca lat czterdziestych. Chodzę między kwaterami i odruchowo szukam grobu Zofii, choć dobrze wiem, że na tym wzgórzu nigdy nie było jej mogiły.',
  osada_rybacka:
    'Chaty na cyplu „Mielizny” wynurzają się dopiero po drugim odpływie, oblepione suszoną żyłką i zapachem jałowcowego dymu. Rybacy uciekali stąd w pośpiechu, zostawiając sieci rozpięte na wietrze, jakby woda miała oddać im coś innego niż ryby.',
  wyspa_radarowa:
    'Krata radaru Bazy R-47 obraca się bez sensu na wietrze, a za drutem wciąż mruga czerwona lampka nasłuchu. Po co wojsku dalekosiężny maszt nad prowincjonalnym zalewem, jeśli nie po to, żeby zagłuszać głosy idące z dna?',
  zatopiona_katedra:
    'Wieża Zatopionej Katedry jest starsza niż wszystkie kapliczki Przypławia i stoi w wodzie z kamiennym uporem. Pod nawą czeka krypta, w której zamiast popiołu chowano imiona — czuję w karku chłód, jakbym zbliżał się do własnej metryki.',
  miasteczko_widmo:
    'Ten sam rynek, ten sam kościół, ten sam układ płotów — tylko przesunięty o kilometr i martwy od listopada 1947 roku. Patrzę na Lustrzane Miasto i nagle rozumiem, dlaczego w Starym Przypławiu każdy próg wydawał mi się odrobinę za równy.',
  bunkier_hydrologii:
    'Betonowa kopuła „Obiektu 04” udaje zwykłą stację pomiarową Instytutu, ale wentylator huczy pod ziemią zbyt ciężko jak na wodowskaz. To tutaj ktoś przeliczył ludzkie życie na metry sześcienne i rzędne zalewu.',
  wielki_most:
    'Przęsło mostu „Krakus” wisi nad wąwozem od wybuchu w 1947 roku jak przerwane zdanie. Z tej wysokości widać jednocześnie Stary Przypław i Lustrzane Miasto — dwie połowy tej samej tajemnicy, którym ktoś celowo odciął drogę.',
  solna_pustynia:
    'Biała skorupa aż po horyzont, ani kropli rzecznej wody i tylko suchy chrzęst pod podeszwami. Podobno pakt nigdy tu nie sięgnął — może właśnie na tej pustej bieli ukryto to, czego rzeka nie zdążyła zabrać w czterdziestym siódmym.',
  autostrada_solna:
    'Dwa kilometry równego asfaltu prosto przez górską przełęcz na północ od Zapory 47. Sodowe lampy migają w rytmie silnika — ta droga prowadzi do górniczej Osady Szyb-7 i wielkiej Kopalni Soli S-47.',
  osada_szyb_7:
    'Mała górnicza osada na płaskowyżu pod 1000-metrową Górą Solną, a tuż obok czarna, 38-metrowa wieża wyciągowa Kopalni S-47. Na placu panuje ciężka cisza — jak po wypadku, o którym nikt nie chce mówić na głos.',
  solnogrod:
    'Stolica województwa rozlana na dziesięć kilometrów między obwodnicą a polami rolnymi. Pod tymi blokami i ratuszem biegnie ta sama żyła czarnej soli co pod Przypławiem — a przed wyborami ktoś słucha każdego kranu w mieście.',
};

/* ------------------------------------------------------------------ */
/* Monologi przy pierwszym zejściu do wielkich podziemi                */
/* ------------------------------------------------------------------ */

export const UNDERGROUND_MONOLOGUES: Partial<Record<InteriorId, string>> = {
  podziemne_miasto:
    'Pod dnem Nowego Brzegu bije drugie serce tej doliny — „Solnik-Bis”, podziemny rynek i stacja Metra M-47, której nie ma na żadnej mapie powiatu. Wentylatory szumią jak spiętrzona rzeka, a na ceratach w barze mlecznym wciąż czekają nazwiska z 1947 roku.',
  szacht_solny:
    'Klatka szybowa pachnie zimnym żelazem i suchą solą, która wysusza gardło po pierwszym oddechu. Tu na dole nie słychać deszczu ani rozlewiska — tylko dawne głosy górników, zapisane w białych ścianach jak na taśmie magnetofonowej.',
  krypta_katedry:
    'Zimno studni i zapach mokrej gliny. W niszach stoją dziesiątki urn bez popiołu, każda z pojedynczą kartką w środku — całe pokolenie oddało tu swoje imiona rzece, a ja boję się policzyć, której urny tu brakuje.',
  archiwum_obiektu_04:
    'Wąski zapach suchego papieru, ozonu i starego kleju biurowego. Za pancernymi drzwiami „Obiektu 04” nie ma potworów — są teczki, kosztorysy i taśmy z 1979 roku, a to bywa znacznie straszniejsze niż ludowe opowieści.',
  zatopiony_kosciol:
    'Krople spadają ze sklepienia na rozmiękłe ławki w równym, powolnym takcie, jak zegar w sieni matki. W listopadzie czterdziestego siódmego chór śpiewał tu po kolana w wodzie — a echo tej nocy wciąż nie chce wyjść przez drzwi.',
  kopalnia_s47:
    'Powietrze w Kopalni Soli S-47 jest suche, ciężkie i pachnie starym smarem z szyn wąskotorowych. Przede mną rozchodzi się pięć i pół kilometra podziemnych wyrobisk, a gdzieś w tym mroku zginął mierniczy Wiktor Krawczyk.',
};

/* ------------------------------------------------------------------ */
/* Monologi po złożeniu każdego z 20 zeznań Kodeksu Zalanych           */
/* ------------------------------------------------------------------ */

export const TESTIMONY_MONOLOGUES: Record<string, string> = {
  test_1:
    'Więc to nie była legenda na postrach dzieci. W 1947 roku w zakrystii naprawdę złożono podpisy — wieś oddała imiona, żeby woda oszczędziła dachy, a piąty wers kroniki wciąż krwawi luką po imieniu Zofii.',
  test_2:
    'Kubek z niebieskim paskiem, wiadro stawiane prawą ręką, paznokieć wystukujący takt zegara po trzeciej. Matka nie zniknęła z domu — została w nim bez imienia, zawieszona między progiem a wodą.',
  test_3:
    'Taśma z kina „Bałtyk” urywa się zawsze w tym samym metrze, dokładnie w chwili podpisu. Nowy Brzeg zmontowano jak kronikę filmową z wyciętymi klatkami — miało zostać czyste miasto bez ludzi z tamtej nocy.',
  test_4:
    'Dyżurny wciąż wywołuje skład, który nigdy nie przyjedzie, a dzieci odpowiadają mu chórem z pustego peronu. W tej dolinie nawet kolej zatrzymała zegary, bo nikt nie odważył się podbić ostatniego biletu.',
  test_5:
    'Klasa Haliny zapisywała w zeszytach w kratkę przyszłość zamiast przeszłości, jakby bała się obejrzeć za siebie. Kiedy dzieci wreszcie domknęły ostatnią linijkę, czas w Przypławiu drgnął pierwszy raz od lat.',
  test_6:
    'Zakład Karny „Solnik” nie pilnował przestępców — pilnował ciszy. W celi czternastej zamykano każdego, kto głośno wypowiedział zakazane imię, aż mury same nauczyły się szeptać wykreślone nazwiska.',
  test_7:
    'Stary klucz ojca spod mokrej wycieraczki otwiera nie tylko komórkę, lecz przejście między domem a solnymi wyrobiskami. Górnicy wiedzieli, że śluza nie słucha samej stali — słucha głosu obu brzegów.',
  test_8:
    'Latarnia Leona nie świeciła dla barek z solą, tylko dla ludzi wracających z mgły bez nazwiska. Kiedy połączyłem oba dzienniki, światło nad wodą przestało kłamać — wreszcie ma własny kurs.',
  test_9:
    'Metryka z puszki po herbacie i głos rzeki czytającej umowę złożyły się w pełne imię: Zofia Wójcik. Teraz mam w ręku coś więcej niż papier — mam słowo, które Monolit na dnie będzie musiał wysłuchać.',
  test_10:
    'Sierżant Kowalczyk przez lata chował w kartotekach ludzi wpisanych bez nazwiska, a matka figurowała w trzech teczkach naraz. Nawet milicja wiedziała, że z tą doliną stało się coś, czego nie obejmuje żaden paragraf.',
  test_11:
    'Pociąg numer 47 miał wywieźć podpisaną umowę o trzeciej osiem w listopadzie 1947 roku i nigdy nie wyjechał z mgły. Maszynista Bolesław może wreszcie przestawić zwrotnicę — ta noc czekała na niego czterdzieści lat.',
  test_12:
    'W zatopionym kościele chór stał po kolana w wodzie, a latarnik na brzegu stawiał kreski za każdy dzień bez imion. Światło znad rzeki i tamta nawa były dwiema połowami tej samej modlitwy o powrót.',
  test_13:
    'Zimno mi się zrobiło na sam widok pieczątki „MAKIETA — skala 1:1”. Stary Przypław, po którym chodziłem od dziecka, był kopią zbudowaną według kalki Instytutu — prawdziwą wieś zatopiono kilometr dalej, w Lustrzanym Mieście.',
  test_14:
    'Nie mogę oderwać wzroku od dopisku na pudełku szpuli: „zgon potwierdzony, 14 listopada 1979”. Przez cały ten czas w domu matki nie rozmawiałem z żywym Tomaszem — słuchałem solnego echa, które Obiekt 04 wypuścił w sieni.',
  test_15:
    'Kartka w urnie Zofii została czysta, bo ktoś wyniósł ją przed falą. A dziecko z 1947 roku nigdy nie dostało własnej urny — ma tylko pustą skrzynkę na Białej Pustyni. Rzeka wypuściła jedno imię. Moje.',
  test_16:
    'W Sali 1979 w „Brzezinie” Tomasz nie chorował na płuca — płukano mu pamięć solanką po tym, jak próbował sam otworzyć śluzę. Do końca powtarzał, że w czterdziestym siódmym ktoś jeszcze pukał od środka, a oni zamknęli drzwi na klucz.',
  test_17:
    'Rozkaz o 02:14 przyszedł wprost z Obiektu 04: zamknąć zasuwy od pierwszej do trzeciej i nie włączać syren, choć na grobli paliły się jeszcze lampy. W 1979 roku zrobili to drugi raz — ta powódź nigdy nie była przypadkiem.',
  test_18:
    'Maszt Bazy R-47 nigdy nie pilnował nieba. Miał dusić eter nad doliną i zagłuszać wołania ze starej wsi oraz echa wracające w siedemdziesiątym dziewiątym — tylko woda i tak przebiła się przez ich strefę ciszy.',
  test_19:
    'Między Odwróconym Lasem a Białą Pustynią Solną kończy się zasięg rzeki i zaczyna jej własna anomalia. Tam, gdzie woda nigdy nie doszła, w suchej skrzynce schowano prawdę o dziecku z 1947 roku — poza zasięgiem paktu.',
  test_20:
    'Teraz wszystko układa się w jeden przerażający plan: „Solnik-Bis” i głęboki węzeł Metra M-47 nie były schronem ani kopalnią. Pod dnem doliny wybudowano podziemny rezerwuar pamięci, w którym sól miała na wieki zamknąć głosy zatopionych.',
  ...MINE_MONOLOGUES,
};

/* ------------------------------------------------------------------ */
/* Monologi po uruchomieniu kolejnych śluz                             */
/* ------------------------------------------------------------------ */

export const SLUICE_MONOLOGUES: Record<string, string> = {
  sluice_1:
    'Korba ustąpiła z ciężkim jękiem żelaza, a woda wreszcie cofnęła się o dwa i pół metra. Z mułu wychodzą nasypy Zatopionej Stacji i mury „Solnika” — rzeka zaczyna oddawać to, co chowała pod powierzchnią.',
  sluice_2:
    'Druga śluza puściła ze zgrzytem żwiru i odsłoniła progi doliny. Wyrobiska solne, Latarnia Rzeczna i stara Zatopiona Katedra stoją teraz otworem — czuję, że zbliżam się do samego rdzenia tego, co stało się w czterdziestym siódmym.',
  sluice_3:
    'Ostatnia woda zeszła z głuchym rechotem w dół koryta. Dno rzeki leży przede mną nagie i ciche, a za solną fosą otworzyła się Biała Pustynia — tam, przy Słonym Źródle, czeka matka i kamień, od którego wszystko się zaczęło.',
};

/* ------------------------------------------------------------------ */
/* 14 „Chwil Zadumy” — punkty wyciszenia i uporządkowania śledztwa     */
/* ------------------------------------------------------------------ */

export interface ContemplationSpotDef {
  id: string;
  title: string;
  subtitle: string;
  region: RegionId;
  interiorId?: InteriorId;
  x: number;
  z: number;
  accessibleAtWater: WaterLevel;
  /** Statyczny akapit otwierający charakterystyczny dla tego miejsca. */
  placeReflection: string;
}

export const CONTEMPLATION_SPOTS: ContemplationSpotDef[] = [
  ...WILD_CONTEMPLATION,
  ...MASSIF_CONTEMPLATION,
  {
    id: 'zaduma_grobla',
    title: 'Ławka przy grobli Starego Przypławu',
    subtitle: 'Widok na zalane podwórka i łódź Józefa',
    region: 'stary_przyplaw',
    x: -14,
    z: -278,
    accessibleAtWater: 3,
    placeReflection:
      'Deski ławki są mokre od listopadowej mgły, ale dobrze choć na minutę usiąść i nie słyszeć własnych kroków. Przede mną czarna woda liże stare progi Przypławia, a przy grobli lekko kołysze się łódź Józefa — jakby cała wieś wstrzymywała oddech przed odpowiedzią.',
  },
  {
    id: 'zaduma_okno_matki',
    title: 'Okno w domu matki',
    subtitle: 'Stół w kratkę, parapet i cisza sieni',
    region: 'stary_przyplaw',
    interiorId: 'dom_matki',
    x: -5.5,
    z: -3.5,
    accessibleAtWater: 3,
    placeReflection:
      'Opieram łokcie o chłodny parapet w kuchni Wójcików. Na szybie wciąż widać zacieki po dawnej parze z czajnika, a za oknem woda stoi o krok od dawnego sadu — tu każda rzecz czeka na kogoś, kto wyjdzie z sieni i zawoła ją po imieniu.',
  },
  {
    id: 'zaduma_nowy_brzeg',
    title: 'Bulwar nad rozlewiskiem w Nowym Brzegu',
    subtitle: 'Skraj miejskiego płaskowyżu nad wodą',
    region: 'nowy_brzeg',
    x: 246,
    z: -214,
    accessibleAtWater: 3,
    placeReflection:
      'Z murku na skraju Nowego Brzegu widać oba światy naraz: z tyłu neony kina „Bałtyk” i zapach spalin z PKS-u, z przodu ciche rozlewisko połykające dawną wieś. Miasto udaje, że żyje w 1987 roku, ale jego fundamenty wciąż stoją w tamtej jesieni sprzed czterdziestu lat.',
  },
  {
    id: 'zaduma_kapliczki',
    title: 'Skraj Archipelagu Kapliczek',
    subtitle: 'Kamienna grobla przy zakrystii księdza Marka',
    region: 'archipelag_kapliczek',
    x: -244,
    z: -60,
    accessibleAtWater: 3,
    placeReflection:
      'Wokół kępy szeleszczą przemarznięte tataraki, a na wietrze pobrzękuje mały dzwonek przy kapliczce. W takich miejscach łatwo pojąć, jak desperacki był rok czterdziesty siódmy — kiedy ludzie woleli podpisać umowę z wodą niż patrzeć, jak znikają ich domy.',
  },
  {
    id: 'zaduma_sanatorium',
    title: 'Taras Sanatorium „Brzezina”',
    subtitle: 'Biała skarpa ponad mgłą rozlewiska',
    region: 'sanatorium_brzezina',
    x: -286,
    z: -454,
    accessibleAtWater: 3,
    placeReflection:
      'Stąd, spod białej werandy „Brzeziny”, dolina wygląda jak stara, wyblakła fotografia przykryta bibułką mgły. W powietrzu wciąż czuć słaby ślad chloru i solanki — myślę o ludziach, którzy stali przy tej samej barierce i próbowali przypomnieć sobie własny adres.',
  },
  {
    id: 'zaduma_zapora',
    title: 'Korona Zapory 47',
    subtitle: 'Barierka nad betonowym przelewem',
    region: 'elektrownia_wodna',
    x: 24,
    z: -548,
    accessibleAtWater: 3,
    placeReflection:
      'Pod dłońmi na stalowej poręczy czuję drobne, nieustanne drżenie betonu. W 1947 roku wystarczył jeden podpis i jeden ruch dźwigni, żeby zmienić żywą dolinę w zbiornik retencyjny — a woda od tamtej nocy pamięta każdą sekundę spiętrzenia.',
  },
  {
    id: 'zaduma_radar',
    title: 'Punkt widokowy Bazy R-47',
    subtitle: 'Wzgórze pod masztem nasłuchowym',
    region: 'wyspa_radarowa',
    x: 504,
    z: -422,
    accessibleAtWater: 3,
    placeReflection:
      'Z wierzchołka wzgórza widać całą wschodnią połowę doliny aż po mgłę nad Lustrzanym Miastem. Nad głową cicho skrzypi kratownica radaru — przez czterdzieści lat zagłuszali stąd eter, a i tak nie potrafili uciszyć wody.',
  },
  {
    id: 'zaduma_las',
    title: 'Skraj Odwróconego Lasu',
    subtitle: 'Białe pnie olch nad czarnym lustrem',
    region: 'las_utopionych',
    x: -504,
    z: -182,
    accessibleAtWater: 3,
    placeReflection:
      'Czarna tafla między pobielonymi solą pniami stoi tak gładko, że na chwilę tracę poczucie, gdzie jest góra, a gdzie dół. W tej ciszy słychać nawet kapiącą z gałęzi wilgoć — człowiek zaczyna rozumieć, dlaczego odbicie potrafi czasem zastąpić oryginał.',
  },
  {
    id: 'zaduma_stacja',
    title: 'Peron Zatopionej Stacji',
    subtitle: 'Krawędź nasypu przy torach Przypław-Wschód',
    region: 'zatopiona_stacja',
    x: 254,
    z: 22,
    accessibleAtWater: 2,
    placeReflection:
      'Siadam na chłodnym betonie peronu, skąd zardzewiałe szyny prowadzą prosto ku północy i tunelowi. Pachnie mokrym żelazem i starym podkładem kolejowym — tutaj wszystko wygląda tak, jakby ostatni pociąg miał dopiero wjechać z mgły.',
  },
  {
    id: 'zaduma_solnik',
    title: 'Dziedziniec ZK „Solnik”',
    subtitle: 'Pusty plac apelowy w cieniu wieżyczek',
    region: 'wiezienie_solne',
    x: -294,
    z: 178,
    accessibleAtWater: 2,
    placeReflection:
      'Na dziedzińcu „Solnika” wiatr niesie biały pył z wyrobisk i uderza nim o zardzewiałe kraty bloku. Gdy człowiek stanie pośrodku tego placu, przestaje się dziwić, dlaczego w dolinie nikt nie lubił rozmawiać głośno o czterdziestym siódmym.',
  },
  {
    id: 'zaduma_latarnia',
    title: 'Pomost przy Latarni Rzecznej',
    subtitle: 'Cypel portowy nad Cmentarzyskiem Barek',
    region: 'cmentarzysko_barek',
    x: 258,
    z: 248,
    accessibleAtWater: 1,
    placeReflection:
      'Poniżej pomostu leżą wyciągnięte na błoto wraki barek, a za plecami grzeje jeszcze szkło starej soczewki latarnianej. Leon miał rację: światło w takim miejscu nie prowadzi statków, tylko pilnuje, żeby mgła nie ukradła człowiekowi drogi powrotnej.',
  },
  {
    id: 'zaduma_katedra',
    title: 'Podest Zatopionej Katedry',
    subtitle: 'Kamienne stopnie przed wejściem do krypty',
    region: 'zatopiona_katedra',
    x: -46,
    z: 996,
    accessibleAtWater: 1,
    placeReflection:
      'Kamienne stopnie są śliskie od soli, która zeszła wraz z drugą falą odpływu. Nade mną wisi niemy dzwon katedry, a pod nogami leży krypta pełna glinianych imion — trudno o lepsze miejsce, żeby zebrać myśli przed zejściem jeszcze niżej.',
  },
  {
    id: 'zaduma_metro_m47',
    title: 'Galeria nad dyspozytornią Metra M-47',
    subtitle: 'Podziemne Miasto „Solnik-Bis” pod dnem Nowego Brzegu',
    region: 'nowy_brzeg',
    interiorId: 'podziemne_miasto',
    x: 0,
    z: -46,
    accessibleAtWater: 3,
    placeReflection:
      'W głębi „Solnika-Bis” szum wentylatorów brzmi jak daleki przypływ za betonową ścianą. Patrząc na wygaszone tablice rozjazdów M-47, uświadamiam sobie, ile pracy włożono w to, by pod spokojnym miastem z 1987 roku ukryć całą prawdę o dolinie.',
  },
  {
    id: 'zaduma_zrodlo',
    title: 'Skraj Słonego Źródła',
    subtitle: 'Suche dno starego koryta przed Monolitem',
    region: 'dno_rzeki',
    x: 10,
    z: 132,
    accessibleAtWater: 0,
    placeReflection:
      'Żwir na dnie starego koryta przesechł i chrzęści pod stopami jak gruboziarnista sól. Przede mną stoi ciemny kamień paktu, a cała dolina — od Przypławia po Zaporę 47 — wydaje się teraz leżeć na dłoni. Czas zebrać w całość wszystko, co odkryłem.',
  },
  ...MINE_CONTEMPLATION_SPOTS,
  ...CAPITAL_CONTEMPLATION_SPOTS,
];

/* ------------------------------------------------------------------ */
/* Dynamiczne budowanie refleksji w trybie „Chwila Zadumy”             */
/* ------------------------------------------------------------------ */

export interface ContemplationContent {
  heading: string;
  actLabel: string;
  paragraphs: string[];
  summaryBullets: string[];
}

function getActLabel(waterLevel: WaterLevel, solvedCount: number): string {
  if (waterLevel === 0) return 'Akt IV · Suche Dno Doliny';
  if (waterLevel === 1 || solvedCount >= 10) return 'Akt III · Odsłonięte Progi';
  if (waterLevel === 2 || solvedCount >= 5) return 'Akt II · Pierwszy Odpływ';
  return 'Akt I · Wysoka Woda (1987)';
}

export function buildContemplationParagraphs(
  spot: ContemplationSpotDef,
  snap: GameSnapshot,
): ContemplationContent {
  const solved = new Set(snap.solvedTestimonies);
  const solvedCount = snap.solvedTestimonies.filter((id) => !/^(mine|cap)_test_/.test(id)).length;
  const waterInfo = WATER_LABELS[snap.waterLevel];
  const actLabel = getActLabel(snap.waterLevel, solvedCount);

  const hasZofiaHome = solved.has('test_2');
  const hasZofiaPact = solved.has('test_9');
  const hasPact1947 = solved.has('test_1');
  const hasSanatorium = solved.has('test_16');
  const hasDamOrder = solved.has('test_17');
  const hasRadarSilence = solved.has('test_18');
  const hasModel = solved.has('test_13');
  const hasTomasz1979 = solved.has('test_14');
  const hasChild1947 = solved.has('test_15');
  const hasDesertBorder = solved.has('test_19');
  const hasUndergroundCity = solved.has('test_20');

  const paragraphs: string[] = [spot.placeReflection];

  // Akapit 2: stan śledztwa i poziomu wody
  if (solvedCount === 0) {
    paragraphs.push(
      `Woda wciąż stoi wysoko (${waterInfo.meter}) i trzyma połowę doliny pod ciemnym lustrem. W kieszeni mam dopiero początek notatek: nazwisko matki wracające co roku w spisie, szept z sieni i zamkniętą na głucho śluzę, która nie drgnie, dopóki nie złożę pierwszych zeznań.`,
    );
  } else if (snap.waterLevel === 3) {
    paragraphs.push(
      `Ułożyłem już ${solvedCount} ${solvedCount === 1 ? 'zeznanie' : solvedCount < 5 ? 'zeznania' : 'zeznań'} w Kodeksie, ale woda nadal stoi na poziomie ${waterInfo.meter}. Dopiero kiedy śluza przy grobli spuści pierwszą falę, zobaczę, co dolina ukryła na niższych progach.`,
    );
  } else if (snap.waterLevel === 2) {
    paragraphs.push(
      `Po pierwszym odpływie (${waterInfo.meter}) dolina przestała udawać spokojny zalew — z mułu wyszły mury „Solnika”, peron stacji i ślady, których nikt nie zdążył zamazać. Mam już tyle złożonych zeznań: ${solvedCount}. Z każdym kolejnym coraz wyraźniej słyszę, jak 1947 i 1979 splatają się w jedną historię.`,
    );
  } else if (snap.waterLevel === 1) {
    paragraphs.push(
      `Stan wody spadł do ${waterInfo.meter}, odsłaniając solne wyrobiska, latarnię Leona i starą Zatopioną Katedrę. Z ${solvedCount} zeznaniami w zeszycie nie szukam już plotek o duchach — składam w całość świadectwo zbrodni, przemilczenia i paktu, za który zapłaciła moja rodzina.`,
    );
  } else {
    paragraphs.push(
      `Koryto wyschło do ${waterInfo.meter}, a w moim zeszycie zapisało się już ${solvedCount} zeznań. Nie zostało już prawie nic pod wodą — teraz liczy się tylko to, co zrobię z tą prawdą, kiedy stanę naprzeciw Zofii i kamienia przy Słonym Źródle.`,
    );
  }

  // Akapit 3: wątek matki Zofii i paktu 1947
  if (hasZofiaPact) {
    paragraphs.push(
      'Znam już pełne imię, które wymazano z piątego wersu kroniki: Zofia Wójcik. Metryka z puszki po herbacie i echo paktu nad wodą złożyły się w jedno — matka oddała swoje imię rzece, a teraz Monolit na dnie ma co oddać i wie, do kogo to imię należy.',
    );
  } else if (hasZofiaHome || hasPact1947) {
    paragraphs.push(
      'Wszystko krąży wokół tej samej daty i tej samej kuchni. W 1947 roku w zakrystii podpisano umowę z rzeką, oddając jej ludzkie imiona za ocalenie domów — a moja matka wraca dziś o trzeciej nad ranem z wiadrem, bo wciąż czeka, aż ktoś zawoła ją po ludzku.',
    );
  } else {
    paragraphs.push(
      'Tomasz powtarza, żebym nie zamykał sieni na haczyk, bo matka przychodzi po trzeciej z wiadrem i zostawia sól na deskach. Zanim cokolwiek zrozumiem o tej dolinie, muszę sprawdzić dom Wójcików, kronikę księdza Marka i dowiedzieć się, dlaczego ludzie mówią tu do siebie tylko nazwiskami.',
    );
  }

  // Akapit 4: spisek 1947/1979 (Sanatorium, Zapora, R-47, Obiekt 04, Podziemne Miasto)
  if (hasModel || hasTomasz1979 || hasUndergroundCity) {
    const parts: string[] = [];
    if (hasModel) {
      parts.push(
        'Stary Przypław okazał się makietą 1:1 zbudowaną przez Instytut, podczas gdy prawdziwa wieś z 1947 roku spoczęła w Lustrzanym Mieście',
      );
    }
    if (hasTomasz1979) {
      parts.push(
        'Tomasz nie żyje od 14 listopada 1979 roku — w sieni odzywa się tylko jego solne echo wypuszczone przez Obiekt 04',
      );
    }
    if (hasUndergroundCity) {
      parts.push(
        'pod dnem Nowego Brzegu wybudowano „Solnik-Bis” i Metro M-47 jako podziemny rezerwuar pamięci',
      );
    }
    paragraphs.push(
      `Najtrudniej udźwignąć skalę tego kłamstwa: ${parts.join('; ')}. Ta dolina nie była tylko zalana — została starannie zaprojektowana tak, żebyśmy nigdy nie zapytali o oryginalny adres.`,
    );
  } else if (hasSanatorium || hasDamOrder || hasRadarSilence) {
    const parts: string[] = [];
    if (hasDamOrder) {
      parts.push('o 02:14 kazano zamknąć zasuwy Zapory 47 bez syren — i powtórzono to w 1979 roku');
    }
    if (hasSanatorium) {
      parts.push('w Sali 1979 w „Brzezinie” płukano Tomaszowi pamięć solanką po próbie otwarcia śluzy');
    }
    if (hasRadarSilence) {
      parts.push('Baza R-47 utrzymywała nad doliną strefę ciszy, zagłuszając wołania spod wody');
    }
    paragraphs.push(
      `Ślady z górnego pierścienia nie zostawiają złudzeń: ${parts.join(', a ')}. Ktoś na górze — prawdopodobnie za drzwiami tajnego Obiektu 04 — pilnował, żeby ani 1947, ani 1979 rok nigdy nie wyszły poza tę kotlinę.`,
    );
  }

  // Akapit 5: tożsamość bohatera (dziecko z 1947 / finał)
  if (hasChild1947) {
    paragraphs.push(
      hasDesertBorder
        ? 'Najcięższy dowód czekał w krypcie i za granicą Odwróconego Lasu, na Białej Pustyni Solnej. Dziecko z czterdziestego siódmego, dla którego zabrakło urny, ma tam tylko pustą skrzynkę — bo rzeka je wypuściła. To ja jestem tym ocalałym, a moje imię nigdy nie należało do paktu.'
        : 'W krypcie pod katedrą brakuje jednej urny — urny dziecka z 1947 roku, które rzeka wypuściła, a brat Ignacy i doktor Krystyna wskazują wprost na mnie. Nie przyjechałem tu przypadkiem na delegację: wróciłem po adres i imię, które mi odebrano, zanim nauczyłem się je wymawiać.',
    );
  } else if (snap.waterLevel <= 1) {
    paragraphs.push(
      'Czuję, że pod wszystkimi aktami i taśmami kryje się jeszcze jedna brakująca kartka — odpowiedź na pytanie, dlaczego to właśnie moje nazwisko widniało na przydziale z 1987 roku. Krypta katedry, bunkier na zachodzie i suche dno rzeki muszą mieć brakujący klucz.',
    );
  }

  // Zwięzła kartka „Co już wiemy” (2–5 konkretnych faktów)
  const summaryBullets: string[] = [];

  if (hasPact1947) {
    summaryBullets.push('1947 (Zakrystia): Wieś podpisała pakt z rzeką — imiona w zamian za ocalenie domów.');
  } else {
    summaryBullets.push('1987 (Powrót): Nazwisko zmarłej matki Zofii wciąż wraca w spisie Starego Przypławia.');
  }

  if (hasZofiaPact) {
    summaryBullets.push('Zofia Wójcik: Złożona metryka i echo paktu przywracają jej imię przed Monolitem.');
  } else if (hasZofiaHome) {
    summaryBullets.push('Dom matki: Zofia wraca o 3:00 z wiadrem i kubkiem, czekając na wywołanie po imieniu.');
  }

  if (hasDamOrder || hasSanatorium || hasRadarSilence) {
    const pieces: string[] = [];
    if (hasDamOrder) pieces.push('rozkaz z 02:14 na Zaporze 47');
    if (hasSanatorium) pieces.push('Sala 1979 w „Brzezinie”');
    if (hasRadarSilence) pieces.push('strefa ciszy Bazy R-47');
    summaryBullets.push(`Zapora i Instytut: Powiązano ${pieces.join(', ')} z blokadą prawdy z 1947 i 1979 r.`);
  }

  if (hasModel) {
    summaryBullets.push('Obiekt 04 (Makieta 1:1): Stary Przypław to kopia; oryginalną wieś zalano w Lustrzanym Mieście.');
  }

  if (hasTomasz1979) {
    summaryBullets.push('Rok 1979 (Tomasz): Brat zginął 14 XI 1979; w domu matki odzywa się solne echo z bunkra.');
  }

  if (hasChild1947) {
    summaryBullets.push('Krypta i Pustynia: Dziecko bez urny z 1947 r. to Ty — Twoje imię nigdy nie trafiło do rzeki.');
  } else if (hasUndergroundCity) {
    summaryBullets.push('Solnik-Bis i Metro M-47: Podziemne miasto pod dnem służyło za solny rezerwuar pamięci.');
  }

  if (summaryBullets.length < 2) {
    summaryBullets.push(
      `Postęp śledztwa: ${solvedCount} złożonych zeznań · aktualny poziom wody ${waterInfo.meter} (${waterInfo.title}).`,
    );
  }

  return {
    heading: spot.title,
    actLabel,
    paragraphs: paragraphs.slice(0, 5),
    summaryBullets: summaryBullets.slice(0, 5),
  };
}
