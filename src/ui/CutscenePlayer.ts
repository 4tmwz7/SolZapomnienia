/**
 * CutscenePlayer — lekki, przezroczysty kinowy overlay 35 mm nakładany bezpośrednio
 * na główny canvas gry 3D („Sól Zapomnienia: Kronika Zalanych”).
 *
 * 17 pełnych cutscenek fabularnych ze spokojnym, czytelnym tempem napisów (6.5–10.5 s
 * na każdą kwestię), pauzą [P], przejściem do następnego napisu [Spacja] i pominięciem [Esc].
 *
 * Użycie:
 *   const cutscenes = new CutscenePlayer({
 *     onStart: (id, duration) => engine.startCinematicCutscene(id, duration),
 *     onTick: (_id, elapsed) => engine.setCinematicTime(elapsed),
 *     onEnd: (id) => engine.stopCinematicCutscene(),
 *   });
 *   cutscenes.play('intro');
 *
 * `stop()` to twarde zatrzymanie bez `onEnd` (np. sprzątanie). Pomiń / naturalny
 * koniec płynnie wygasza obraz i wywołuje `onEnd(id)`.
 */

import { audioEngine } from '../systems/AudioEngine';
import { voiceSynth } from '../systems/VoiceSynth';

import { FINALE_LINES, type FinaleEnd } from '../data/finale';

export type CutsceneId =
  | 'intro'
  | 'dom_matki'
  | 'sluice'
  | 'sanatorium_1979'
  | 'obiekt04'
  | 'sluice_2'
  | 'podziemne_miasto'
  | 'krypta_imion'
  | 'sluice_3'
  | 'monolith'
  | 'case2_intro'
  | 'case2_1962'
  | 'case2_0312'
  | 'cap_intro'
  | 'cap_nina'
  | 'cap_klarowka'
  | 'cap_noc'
  | 'final_imiona'
  | 'final_mikrofon'
  | 'final_cisza'
  | 'final_centrala';

export interface CutsceneCallbacks {
  onStart?: (id: CutsceneId, duration: number) => void;
  onTick?: (id: CutsceneId, elapsed: number, duration: number) => void;
  onEnd?: (id: CutsceneId) => void;
  /** true = okolica kadru jeszcze się buduje; scena czeka na czarnym ekranie. */
  hold?: () => boolean;
}

interface NarratorLine {
  start: number;
  end: number;
  text: string;
}

interface SceneDef {
  id: CutsceneId;
  rollNumber: number;
  duration: number;
  titleEnd: number;
  kicker: string;
  title: string;
  subtitle: string;
  lines: NarratorLine[];
  /** częstotliwość bazowa dronu (Hz) */
  drone: number;
}

const STYLE_ID = 'sz-cutscene-player-style-1987';
const FADE_MS = 850;
const TITLE_START = 0.6;
const TITLE_END = 5.4;

/**
 * Wylicza wygodne, spokojne przedziały czasowe dla napisów cutscenki:
 * każda linia zostaje na ekranie od 6.5 s do 10.5 s, z 0.55 s oddechu między kwestiami.
 */
function buildTimedLines(
  texts: string[],
  startOffset = 1.6,
  gapSec = 0.55,
  tailSec = 1.8,
): { lines: NarratorLine[]; duration: number } {
  const lines: NarratorLine[] = [];
  let cursor = startOffset;
  for (const text of texts) {
    const lineDur = Math.max(6.5, Math.min(10.5, Number((text.length * 0.072 + 2.4).toFixed(2))));
    const start = Number(cursor.toFixed(2));
    const end = Number((cursor + lineDur).toFixed(2));
    lines.push({ start, end, text });
    cursor = end + gapSec;
  }
  const duration = Number((Math.max(cursor - gapSec, startOffset) + tailSec).toFixed(2));
  return { lines, duration };
}

function defineScene(spec: {
  id: CutsceneId;
  rollNumber: number;
  kicker: string;
  title: string;
  subtitle: string;
  drone: number;
  texts: string[];
}): SceneDef {
  const { lines, duration } = buildTimedLines(spec.texts);
  return {
    id: spec.id,
    rollNumber: spec.rollNumber,
    duration,
    titleEnd: TITLE_END,
    kicker: spec.kicker,
    title: spec.title,
    subtitle: spec.subtitle,
    drone: spec.drone,
    lines,
  };
}

const finaleScene = (end: FinaleEnd): SceneDef =>
  defineScene({ id: `final_${end}`, rollNumber: 18, kicker: 'NOC OBECNOŚCI · FINAŁ TRZECH HISTORII', title: FINALE_LINES[end].title, subtitle: 'GODZINA 22:00', drone: 34, texts: FINALE_LINES[end].texts });

const SCENES: Record<CutsceneId, SceneDef> = {
  final_imiona: finaleScene('imiona'),
  final_mikrofon: finaleScene('mikrofon'),
  final_cisza: finaleScene('cisza'),
  final_centrala: finaleScene('centrala'),
  intro: defineScene({
    id: 'intro',
    rollNumber: 1,
    kicker: 'AKT I · PROLOG',
    title: 'POWRÓT DO STAREGO PRZYPŁAWU',
    subtitle: 'LISTOPAD 1987',
    drone: 46,
    texts: [
      'Autobus PKS zatrzymał się nad groblą o wpół do piątej. Kierowca nie zgasił silnika i nie spojrzał w lusterko, kiedy wysiadłem na mokry żwir.',
      'Listopad osiemdziesiątego siódmego. W kieszeni płaszcza mam delegację z Instytutu Hydrologii, ale przyjechałem tu z jednego powodu — nazwisko mojej matki, Zofii Wójcik, co roku wraca w gminnym spisie, choć od lat nie ma jej wśród żywych.',
      'Stary Przypław stoi po parapety w ciężkiej, nieruchomej wodzie. Przewoźnik Józef pamięta ludzi tylko po nazwiskach, a ksiądz Marek chowa kronikę, w której piąty wers sam się rozmazuje od wilgoci.',
      'W tej dolinie woda nie słucha samych śluz. Jeśli chcę dowiedzieć się, co podpisano w listopadzie czterdziestego siódmego, muszę najpierw zejść do domu matki i złożyć zeznania, których nikt tu nie odważył się wypowiedzieć na głos.',
    ],
  }),

  dom_matki: defineScene({
    id: 'dom_matki',
    rollNumber: 2,
    kicker: 'AKT I · DOM WÓJCIKÓW',
    title: 'WIADRO W SIENI',
    subtitle: 'GODZINA TRZECIA NAD RANEM',
    drone: 44,
    texts: [
      'Dom matki pachnie dokładnie tak, jak zapamiętałem: naftaliną z serwantki, mydłem do prania i mokrą wełną płaszcza na haczyku przy drzwiach.',
      'Na podłodze pod ławką bieleje osad soli. Tomasz mówi, że nie wolno zamykać sieni na haczyk, bo po trzeciej matka stawia tu wiadro prawą ręką, siada przy oknie i wystukuje paznokciem rytm ściennego zegara.',
      'Kiedy połączyłem jej kubek z niebieskim paskiem i szept nagrany w progach domu, sól na deskach na chwilę ustąpiła zapachowi gorącej herbaty.',
      'Zofia nie odeszła z Przypławia. Została w tej kuchni bez własnego imienia — a odpowiedź, kto i dlaczego jej je odebrał, leży głębiej pod wodą, za pierwszą śluzą.',
    ],
  }),

  sluice: defineScene({
    id: 'sluice',
    rollNumber: 3,
    kicker: 'AKT II · ZEJŚCIE WODY',
    title: 'PIERWSZY ODPŁYW',
    subtitle: 'POZIOM +2,3 m',
    drone: 40,
    texts: [
      'Korba przy grobli ustąpiła z jękiem żelaza, który poniósł się echem po całym rozlewisku aż pod beton Zapory 47.',
      'Woda zaczęła schodzić ciężko, leniwie, jakby z żalem oddawała każdy metr starej ziemi. Najpierw pokazały się kamienne słupki, potem nasyp kolejowy i zardzewiały dach nastawni.',
      'Mieszkańcy nazywali to pierwszym odpływem i zamykali wtedy okiennice. Z mułu wyłoniły się mury Zakładu Karnego „Solnik”, peron Zatopionej Stacji i droga ku staremu cmentarzowi.',
      'Dolina odsłoniła swoją pierwszą warstwę, ale w sieniach wciąż chrzęści sól. Pod tą wodą nie leżą same ruiny — leżą lata, które ktoś próbował utopić na zawsze.',
    ],
  }),

  sanatorium_1979: defineScene({
    id: 'sanatorium_1979',
    rollNumber: 4,
    kicker: 'AKT II · BRZEZINA I ZAPORA 47',
    title: 'ROK 1979',
    subtitle: 'SALA ZAMKNIĘTA I ROZKAZ Z 02:14',
    drone: 39,
    texts: [
      'Białe pawilony Sanatorium „Brzezina” miały leczyć płuca, ale za zamkniętymi drzwiami Sali 1979 pacjenci dostawali solankę, która powoli wywabiała z pamięci obraz wsi sprzed zalania.',
      'Leżał tu mój brat Tomasz — po tym, jak w listopadzie siedemdziesiątego dziewiątego sam próbował ruszyć zasuwy i przysięgał, że pod ziemią wciąż bije zatopiony dzwon.',
      'A na Zaporze 47 w dzienniku zrzutu została poplamiona olejem kartka: o godzinie drugiej czternaście przyszedł rozkaz zamknąć zasuwy od pierwszej do trzeciej i nie włączać syren, mimo że na grobli paliły się jeszcze lampy.',
      'Pod tamtym wpisem z 1947 roku dopisano inną ręką drugą datę — 1979. Ta dolina nie zatonęła raz przez żywioł. Ktoś celowo topił ją za każdym razem, gdy pamięć podchodziła zbyt blisko powierzchni.',
    ],
  }),

  obiekt04: defineScene({
    id: 'obiekt04',
    rollNumber: 5,
    kicker: 'AKT II · BUNKIER HYDROLOGII',
    title: 'TAŚMA OBIEKTU 04',
    subtitle: 'MAKIETA 1:1 I PRAWDA O TOMASZU',
    drone: 37,
    texts: [
      'Pod betonową kopułą na zachodnim krańcu doliny nie stoi stacja pomiarowa, lecz tajne archiwum Instytutu — „Obiekt 04”, gdzie sól nie zdążyła jeszcze przeżreć akt z pieczątką „Ściśle tajne”.',
      'W teczce projektowej widnieje tylko jeden chłodny napis: „Stary Przypław — makieta w skali jeden do jednego, do zalania próbnego”. Prawdziwa wieś z czterdziestego siódmego zeszła pod wodę kilometr dalej, w Lustrzanym Mieście.',
      'Na magnetofonowej szpuli z 1979 roku słychać spokojny głos Tomasza, zapowiadający własne utonięcie za tydzień. Na pudełku ktoś dopisał ołówkiem: zgon potwierdzony, czternastego listopada.',
      'Dyrektor bunkra zanotował na końcu raportu, że solne echo w sieni działa bez zarzutu — matka go nie rozpozna, rozpozna tylko wiadro. Przez cały ten czas w domu Wójcików rozmawiałem z nagraniem brata, który nie żyje od ośmiu lat.',
    ],
  }),

  sluice_2: defineScene({
    id: 'sluice_2',
    rollNumber: 6,
    kicker: 'AKT III · PROGI DOLINY',
    title: 'ODSŁONIĘTE PROGI',
    subtitle: 'POZIOM +0,2 m',
    drone: 36,
    texts: [
      'Druga śluza przy przejeździe kolejowym puściła ze zgrzytem żwiru i mokrego łańcucha. Woda cofnęła się niemal do poziomu dawnych łąk.',
      'Białe progi Solnych Wyrobisk błysnęły w pochmurnym świetle, a nad Cmentarzyskiem Barek zaświeciła wreszcie Latarnia Rzeczna Leona — nie dla mgły, lecz dla tych, którzy wciąż wracają bez nazwiska.',
      'Na południowym krańcu rozlewiska spod ciężkiej tafli wynurzył się podest Zatopionej Katedry Solnej. Jej dzwon milczy od czterdziestu lat, a pod posadzką otworzyło się zejście do krypty.',
      'Każdy metr, który oddaje rzeka, zbliża mnie do jednego pytania: co właściwie zbudowano pod naszymi stopami i czyje imię ocalało z nocy 1947 roku.',
    ],
  }),

  podziemne_miasto: defineScene({
    id: 'podziemne_miasto',
    rollNumber: 7,
    kicker: 'AKT III · POD DNEM NOWEGO BRZEGU',
    title: 'SOLNIK-BIS',
    subtitle: 'MIASTO POD DNEM RZEKI · METRO M-47',
    drone: 35,
    texts: [
      'Głęboko pod płytami rynku Nowego Brzegu szumią wentylatory miasta, którego nie ma na żadnym planie powiatu: „Solnik-Bis” i podziemna stacja Metra M-47.',
      'W barze mlecznym pod szybem na zatłuszczonych kartkach wciąż widnieją nazwiska ze spisu zaginionych z 1947 roku — przy każdym dzisiejsza data i dopisek bufetowej: zapłacone, przyjdzie po odbiór.',
      'Czerwony tusz na światłokopii dyspozytorni prowadzi trzy tajne chodniki pod Ratusz, pod Zaporę 47 i wprost pod Dno Rzeki, z krótkim rozkazem na marginesie: nie pompować.',
      'To nie był ani schron, ani zwykła kopalnia soli. Pod całą doliną wyciosano podziemny rezerwuar pamięci — chłodną komorę, w której sól miała na zawsze zamknąć głosy zatopionych, żeby nigdy nie wróciły na powierzchnię.',
    ],
  }),

  krypta_imion: defineScene({
    id: 'krypta_imion',
    rollNumber: 8,
    kicker: 'AKT III · KRYPTA KATEDRY SOLNEJ',
    title: 'PUSTA URNA',
    subtitle: 'DZIECKO Z 1947 ROKU',
    drone: 34,
    texts: [
      'W chłodnych niszach pod Zatopioną Katedrą nie ma prochów zmarłych. Brat Ignacy pilnuje tu glinianych urn, w których parafia zamknęła zwinięte kartki z imionami oddanymi rzece w 1947 roku.',
      'Urna Zofii stała wyżej niż reszta — ktoś wyniósł ją przed falą, dlatego kartka w środku pozostała czysta, a atrament nie rozmył się w solance.',
      'Kiedy szept z krypty zaczął liczyć nisze po kolei, zatrzymał się przy ostatniej pustej półce. Jedno dziecko z czterdziestego siódmego nigdy nie dostało własnej urny — ma tylko pustą skrzynkę na Białej Pustyni, gdzie rzeka nigdy nie doszła.',
      'Doktor Krystyna i brat Ignacy mówią to samo: rzeka wypuściła jedno imię. Tym dzieckiem byłem ja — i to dlatego w 1987 roku koperta z delegacją nosiła moje własne nazwisko.',
    ],
  }),

  sluice_3: defineScene({
    id: 'sluice_3',
    rollNumber: 9,
    kicker: 'AKT IV · OSTATNIA ŚLUZA',
    title: 'SUCHE DNO DOLINY',
    subtitle: 'POZIOM -2,4 m',
    drone: 33,
    texts: [
      'Trzecia korba przy szybie wyrobisk była zimna jak rzeczny otoczak, ale piętnaście złożonych zeznań zdjęło z niej ciężar czterdziestu lat milczenia.',
      'Woda zeszła z głuchym rechotem w głąb dawnego koryta. Po raz pierwszy od listopada 1947 roku dno rzeki leży nagie pod otwartym, listopadowym niebem.',
      'W mokrym żwirze widać ślady starych kół, kadłub promu i ścieżkę wiodącą za solną fosę ku Białej Pustyni — a na środku wyschniętego nurtu czernieje kopiec Słonego Źródła.',
      'Wszystkie śluzy są już otwarte. Zostało tylko zejść na dno, stanąć przed Zofią i zdecydować, czy ta dolina ma wreszcie odzyskać swój głos.',
    ],
  }),

  monolith: defineScene({
    id: 'monolith',
    rollNumber: 10,
    kicker: 'FINAŁ · SŁONE ŹRÓDŁO',
    title: 'SŁONE ŹRÓDŁO',
    subtitle: '1947 — 1987',
    drone: 31,
    texts: [
      'W czterdziestym siódmym geolodzy szukali pod doliną pokładów soli, a trafili na kamień, który nie był ze skały — rósł jak kryształ w solance i zapamiętywał każdy głos wypowiedziany nad wodą.',
      'Na tym głazie wsparł się cały pakt: podpisy z zakrystii, milczenie Zapory 47, kłamstwo makiety w Obiekcie 04 i echo Tomasza wracające każdej nocy do sieni Wójcików.',
      'Dziś koryto jest suche, a przy Monolicie stoi Zofia — z solą pod paznokciem i kubkiem z niebieskim paskiem, czekając na jedno prawdziwe słowo, którego rzeka nie zdoła już powtórzyć jak echa.',
      'W ręku mam jej metrykę, świadectwo obu dolin i własne ocalone imię. Cokolwiek teraz wybiorę, zamknie księgę, którą otwarto czterdzieści lat temu.',
    ],
  }),

  case2_intro: defineScene({
    id: 'case2_intro',
    rollNumber: 11,
    kicker: 'HISTORIA II · PROLOG',
    title: 'SZYB SIÓDMY',
    subtitle: 'OSADA SZYB-7 · LISTOPAD 1987',
    drone: 41,
    texts: [
      'Autostrada A-47 kończy się tam, gdzie zaczyna się sól. Za ostatnim znakiem jest rondo, remiza, sklep i komin, którego Instytut nie ma na żadnej mapie.',
      'Przysłano mnie, bo w studniach osady woda robi się słona. Najwięcej wiedział o tym mierniczy Wiktor Krawczyk. Spóźniłem się na rozmowę z nim o jeden pogrzeb.',
      'W protokole stoi: „upadek do Szybu numer cztery, nieuwaga”. Dyrekcja zdążyła już wydrukować klepsydrę, wygłosić przemówienie i zamknąć sprawę przed obiadem.',
      'Jego żona, Jadwiga, siedzi teraz przy centralce. Telefon męża wciąż wisi na linii i brzęczy. Pod osadą jest dwadzieścia sześć kilometrów chodników i ktoś na dole wie, dlaczego nikt nie odbiera.',
    ],
  }),

  case2_1962: defineScene({
    id: 'case2_1962',
    rollNumber: 12,
    kicker: 'HISTORIA II · ROK 1962',
    title: 'CHODNIK JEDENASTU',
    subtitle: 'PIĘĆ UDERZEŃ, PRZERWA, DWA KRÓTKIE',
    drone: 35,
    texts: [
      'Pięć uderzeń, przerwa, dwa krótkie. Tak w kopalni S-47 pyta się, czy po drugiej stronie ktoś żyje. W 1962 roku ktoś odpowiedział. Potem przyjechał beton.',
      'W gazecie napisano o sile wyższej. Siła wyższa miała wieczne pióro i podpis, który przez dwadzieścia pięć lat ani trochę się nie zmienił.',
      'Wdowy dostały jedenaście bukietów. Roznosił je osobiście młody inżynier Borowski, ten sam, który kazał lać. Dziś jest dyrektorem i co roku w kwietniu składa pod grodzią wieniec.',
      'Za grodzią naliczyłem dziesięć lamp. Nazwisk jest jedenaście. Liczyłem trzy razy, bo hydrolog ma obowiązek zauważyć, kiedy czegoś ubywa.',
    ],
  }),

  case2_0312: defineScene({
    id: 'case2_0312',
    rollNumber: 13,
    kicker: 'HISTORIA II · NOC WYPADKU',
    title: 'TRZECIA DWANAŚCIE',
    subtitle: 'GÓRA SOLNA · 1015 M',
    drone: 33,
    texts: [
      'Ze szczytu świat wygląda jak rozsypane zapałki. Stąd Wiktor zobaczył czarny wóz, który gasi światła. Miał lornetkę, zimną herbatę i trzydzieści dwie minuty.',
      'Mógł położyć się spać. Zbiegł szybikiem ratunkowym, sam, po lekarkę, o której w osadzie szeptano, że jest jego kochanką. Była tylko drugą osobą, która umiała liczyć do jedenastu.',
      '„Wracamy do domu”. Tak to brzmi na taśmie. Nie „uciekaj”, nie „ratunku”. Potem jest huk, po nim szum, a w szumie przez chwilę tyka jeszcze zegarek. Potem już nie.',
      'Zegarek stanął, taśma nie. Ktoś zaniósł ją na sam koniec toru i czekał, aż przyjedzie człowiek, który dosłucha. No więc dosłuchałem. Teraz kolej na dyrektora.',
    ],
  }),

  cap_intro: defineScene({
    id: 'cap_intro',
    rollNumber: 14,
    kicker: 'HISTORIA III · PROLOG',
    title: 'WYBORY W CIENIU',
    subtitle: 'SOLNOGRÓD · OSTATNI TYDZIEŃ KAMPANII',
    drone: 43,
    texts: [
      'Mój raport o rzece wrócił z gminy z dopiskiem „urlop zdrowotny”. Niżej ktoś dodał zielonym atramentem: „sprowadzić natychmiast”. W tym województwie zielonym pisze tylko jeden człowiek.',
      'Andrzej Kowal, burmistrz Solnogrodu. Za tydzień wybory, a on od września rozmawia z gośćmi wyłącznie przy odkręconych kranach. Miasto uważa, że zwariował. Miasto nie słyszało, co odpowiadają rury.',
      'Na słupach wiszą dwie twarze: Kowal, który się nie uśmiecha, i komisarz Radecki, który próbuje. Pod słupami, tą samą żyłą co w mojej dolinie, idzie sól.',
      'Tam rzeka zabierała imiona po jednym. Tutaj całe miasto pije z jednego wodociągu. Wysiadam pod Ratuszem i pierwszy raz od dawna nie chce mi się pić.',
    ],
  }),

  cap_nina: defineScene({
    id: 'cap_nina',
    rollNumber: 15,
    kicker: 'HISTORIA III · JEZIORO PÓŁNOCNE',
    title: 'PUSTE MIEJSCE NA ŁAWCE',
    subtitle: 'CHATKA ZA LIPOWCEM',
    drone: 47,
    texts: [
      'Na sznurku w chatce wiszą fotografie jednej ławki. Wiosna, lato, deszcz, śnieg. Na każdej siedzi ten sam człowiek i na każdej zostawia obok siebie wolne miejsce.',
      'Burmistrz co rano ogląda podwozie samochodu lusterkiem, bo ktoś go śledzi. Zgadza się, śledzi. Tęskni za nim i martwi się, że schudł.',
      'Nina Kowal gra tylko lewą ręką. Prawa leży obok klawiszy, zdrowa i bezradna, jak gość, którego nikomu nie przedstawiono. Na frędzlach szalika błyszczy czarna sól.',
      'Znam już jej adres i nie wiem, czy wolno mi go komukolwiek podać. Od trzech lat wszyscy w tej sprawie milczą z miłości. Jeszcze nikomu to nie pomogło.',
    ],
  }),

  cap_klarowka: defineScene({
    id: 'cap_klarowka',
    rollNumber: 16,
    kicker: 'HISTORIA III · HUTA SOLNA',
    title: 'MIASTO NA JEDNEJ ŻYLE',
    subtitle: 'SPÓŁKA „HALIT”, DAWNIEJ OBIEKT 04',
    drone: 32,
    texts: [
      'W księdze „Halitu” nie ma słowa „trucizna”. Jest „klarówka”, norma na głowę i godzina dwudziesta trzecia, bo wtedy, po wieczorze wyborczym, całe miasto nastawi wodę na herbatę.',
      'Rzeka w dolinie brała imiona pojedynczo i przynajmniej wystawiała pokwitowanie. Tutaj policzono to hurtem, z rabatem i pieczątką.',
      'Obie kampanie opłacono z tej samej rubryki: „kultura”. Kwit dla Kowala i kwit dla Radeckiego różnią się tylko numerem. „Halit” nie kupuje wyborów. Kupuje poniedziałek po nich.',
      'Znam ten porządek: rubryki, skala, podpis nieczytelny. W dolinie nazywał się Obiekt 04. Zmienili szyld i kupili lepszy papier.',
    ],
  }),

  cap_noc: defineScene({
    id: 'cap_noc',
    rollNumber: 17,
    kicker: 'HISTORIA III · NOC WYBORCZA',
    title: 'ZAPOWIADAJĄ PRZYMROZEK',
    subtitle: '22 LISTOPADA 1987',
    drone: 38,
    texts: [
      'Termometr pokazuje plus pięć, a w radiu zapowiadają przymrozek. Dzięki temu na ulice mogą wyjechać solarki. Dwie. Jedna pod zawory wodociągu, druga po burmistrza.',
      'W kieszeni mam listę: trzydzieści jeden nazwisk i trzydzieste drugie, skreślone zielonym atramentem. On ocalił jedną osobę i jej o tym nie powiedział. Ona ratuje jego i też milczy.',
      'W oknach zapalają się światła. Ludzie słuchają wyników, szukają kapci, napełniają czajniki. Rano mogą nie pamiętać ostatnich sześciu lat i nikt nie zauważy, że czegoś brakuje.',
      'Na tarasie Ratusza stoją cztery filiżanki. Idę na górę. Po drodze układam mądre zdanie i za każdym razem wychodzi mi to samo: porozmawiajcie ze sobą.',
    ],
  }),
};

const CSS = `
.sz-cutscene{
  --sz-bar:max(0px, calc((100vh - 100vw / 2.39) / 2));
  position:fixed; inset:0; z-index:6000; background:transparent; overflow:hidden;
  opacity:0; pointer-events:none; color:#f1e8d4;
  font-family:'Cormorant Garamond', Georgia, 'Times New Roman', serif;
  transition:opacity .35s ease;
  -webkit-user-select:none; user-select:none;
}
.sz-cutscene[hidden]{display:none !important}
.sz-cutscene.sz-on{opacity:1}
.sz-cutscene.sz-out{opacity:0; transition:opacity 0s linear}
.sz-cutscene::after{
  content:''; position:absolute; inset:0; z-index:1; pointer-events:none;
  background:radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 50%, rgba(0,0,0,.24) 80%, rgba(0,0,0,.52) 100%);
}

.sz-cs-bar{
  position:absolute; left:0; right:0; height:var(--sz-bar); background:#000; pointer-events:none; z-index:2;
  transition:transform .85s cubic-bezier(.2,.8,.2,1);
}
.sz-cs-bar-top{top:0; transform:scaleY(0); transform-origin:50% 0; box-shadow:0 1px 0 rgba(233,220,190,.06)}
.sz-cs-bar-bot{bottom:0; transform:scaleY(0); transform-origin:50% 100%; box-shadow:0 -1px 0 rgba(233,220,190,.06)}
.sz-cutscene.sz-on .sz-cs-bar{transform:scaleY(1)}

.sz-cs-grade{
  position:absolute; inset:0; z-index:3; pointer-events:none;
  background:
    linear-gradient(180deg, rgba(255,186,112,.045), rgba(14,24,34,.03) 52%, rgba(0,0,0,.10)),
    radial-gradient(ellipse at 50% 42%, rgba(255,205,140,.035), rgba(10,18,28,.04) 70%);
}

.sz-cs-title{
  position:absolute; left:0; right:0; top:calc(var(--sz-bar) + 6.5vh);
  display:flex; flex-direction:column; align-items:center; text-align:center;
  padding:0 6vw; z-index:4; pointer-events:none; opacity:0; will-change:opacity, transform;
  text-shadow:0 2px 18px rgba(0,0,0,.9), 0 0 52px rgba(0,0,0,.65);
}
.sz-cs-title::before{
  content:''; position:absolute; left:50%; top:50%; width:min(1180px, 126vw); height:230%;
  transform:translate(-50%,-50%); z-index:-1; pointer-events:none;
  background:radial-gradient(ellipse at center, rgba(2,4,6,.52) 0%, rgba(2,4,6,.28) 38%, rgba(2,4,6,0) 70%);
}
.sz-cs-kicker{
  font:500 12px/1 'IBM Plex Mono', 'Courier New', monospace; letter-spacing:.46em; padding-left:.46em;
  text-transform:uppercase; color:#cfbf93;
}
.sz-cs-h{
  margin:14px 0 0; font:600 clamp(28px, 5vw, 66px)/1.06 'Cormorant Garamond', Georgia, serif;
  letter-spacing:.07em; text-transform:uppercase; color:#f4ebd7;
}
.sz-cs-sub{
  margin-top:11px; font:italic 500 clamp(15px, 1.55vw, 21px)/1.2 'Cormorant Garamond', Georgia, serif;
  letter-spacing:.2em; padding-left:.2em; color:#dccdaa;
}
.sz-cs-sub:empty{display:none}
.sz-cs-rule{
  width:78px; height:1px; margin-top:15px;
  background:linear-gradient(90deg, rgba(207,191,147,0), #cfbf93, rgba(207,191,147,0));
}

.sz-cs-paused-badge{
  position:absolute; left:50%; top:max(14px, calc(var(--sz-bar) * .32));
  transform:translateX(-50%); z-index:6; pointer-events:none;
  padding:6px 14px; border:1px solid rgba(230,213,168,.52); border-radius:2px;
  background:rgba(10,9,7,.76); color:#f3e6c6;
  font:600 11px/1 'IBM Plex Mono', 'Courier New', monospace; letter-spacing:.22em;
  text-transform:uppercase; opacity:0; transition:opacity .2s ease;
  -webkit-backdrop-filter:blur(3px); backdrop-filter:blur(3px);
}
.sz-cutscene.sz-paused .sz-cs-paused-badge{opacity:1}

.sz-cs-subs{
  position:absolute; left:50%; bottom:max(calc(var(--sz-bar) + 4.4vh), 64px);
  transform:translateX(-50%); width:min(1020px, 86vw); text-align:center; z-index:4; pointer-events:none;
}
.sz-cs-subs::before{
  content:''; position:absolute; left:50%; top:50%; width:min(1160px, 114vw); height:250%;
  transform:translate(-50%,-50%); z-index:-1; pointer-events:none;
  background:radial-gradient(ellipse at center, rgba(2,4,6,.68) 0%, rgba(2,4,6,.42) 44%, rgba(2,4,6,0) 76%);
}
.sz-cs-line{
  margin:0; min-height:2.85em; opacity:0;
  font:italic 500 clamp(19px, 2.05vw, 29px)/1.38 'Cormorant Garamond', Georgia, serif;
  color:#f7efde; text-shadow:0 2px 10px rgba(0,0,0,.98), 0 0 34px rgba(0,0,0,.9), 0 0 2px rgba(0,0,0,.95);
  will-change:opacity;
}

.sz-cs-controls{
  position:absolute; z-index:6; top:max(12px, calc(var(--sz-bar) * .30)); right:clamp(14px, 2.4vw, 34px);
  display:inline-flex; align-items:center; gap:8px; pointer-events:auto;
}
.sz-cs-ctrl{
  display:inline-flex; align-items:center; gap:7px; padding:8px 11px;
  border:1px solid rgba(233,220,190,.28); border-radius:2px; background:rgba(6,6,6,.48);
  color:#e9dcbe; font:500 10.5px/1 'IBM Plex Mono', 'Courier New', monospace; letter-spacing:.12em;
  text-transform:uppercase; cursor:pointer; pointer-events:auto;
  -webkit-backdrop-filter:blur(3px); backdrop-filter:blur(3px);
  transition:background .2s ease, border-color .2s ease, opacity .3s ease;
}
.sz-cs-ctrl:hover:not(:disabled){background:rgba(233,220,190,.16); border-color:rgba(233,220,190,.64)}
.sz-cs-ctrl:focus-visible{outline:2px solid #e6d5a8; outline-offset:3px}
.sz-cs-ctrl:disabled{opacity:0; pointer-events:none}
.sz-cs-ctrl.is-active{background:rgba(209,181,116,.24); border-color:rgba(236,216,164,.72); color:#fff7e4}
.sz-cs-ctrl kbd{
  font:600 10px/1 'IBM Plex Mono', 'Courier New', monospace; letter-spacing:.06em;
  padding:2.5px 5px; border:1px solid rgba(233,220,190,.42); border-radius:2px; color:#f4ebd7;
}

.sz-cs-rail{
  position:absolute; left:0; right:0; bottom:max(10px, calc(var(--sz-bar) * .26)); height:28px; z-index:5;
  display:flex; align-items:center; gap:12px; padding:0 clamp(14px, 2.4vw, 34px);
  pointer-events:none;
}
.sz-cs-rail::before{
  content:''; position:absolute; left:0; right:0; top:3px; height:4px; opacity:.55;
  background:repeating-linear-gradient(90deg, rgba(233,220,190,.0) 0 10px, rgba(233,220,190,.16) 10px 15px);
  -webkit-mask-image:linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  mask-image:linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
}
.sz-cs-time{
  font:500 10px/1 'IBM Plex Mono', 'Courier New', monospace; letter-spacing:.14em;
  color:rgba(233,220,190,.68); white-space:nowrap;
}
.sz-cs-progress{position:relative; flex:1; height:2px; background:rgba(233,220,190,.16); overflow:hidden}
.sz-cs-progress-fill{
  position:absolute; inset:0 auto 0 0; width:0;
  background:linear-gradient(90deg, #8d7850, #e6d5a8);
  box-shadow:0 0 8px rgba(230,213,168,.7);
}
.sz-cs-hints{
  font:500 10px/1 'IBM Plex Mono', 'Courier New', monospace; letter-spacing:.11em;
  color:rgba(233,220,190,.62); white-space:nowrap;
}
.sz-cs-roll{
  font:500 10px/1 'IBM Plex Mono', 'Courier New', monospace; letter-spacing:.14em;
  color:rgba(233,220,190,.52); white-space:nowrap;
}

.sz-cs-fade{
  position:absolute; inset:0; z-index:8; background:#000; opacity:1; pointer-events:none;
  will-change:opacity;
}
.sz-cutscene.sz-finishing .sz-cs-fade{opacity:1 !important; transition:opacity ${FADE_MS}ms cubic-bezier(.4,0,.3,1)}

body[data-cutscene="1"] #ui-root,
body[data-cutscene="1"] .szx { opacity: 0 !important; pointer-events: none !important; transition: opacity 0.35s ease; }

@media (max-width:860px){
  .sz-cs-roll, .sz-cs-hints{display:none}
  .sz-cs-controls{gap:5px}
  .sz-cs-ctrl{padding:7px 8px; font-size:9.5px; gap:5px}
}
@media (max-width:720px){
  .sz-cs-title{top:calc(var(--sz-bar) + 4vh)}
  .sz-cs-kicker{font-size:10px; letter-spacing:.34em}
  .sz-cs-subs{width:92vw; bottom:max(calc(var(--sz-bar) + 3.2vh), 52px)}
}
@media (prefers-reduced-motion:reduce){
  .sz-cutscene, .sz-cs-bar{transition-duration:.3s}
}
`;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smooth01(v: number): number {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
}

function fmtTimecode(sec: number): string {
  const totalFrames = Math.floor(Math.max(0, sec) * 24);
  const frames = totalFrames % 24;
  const totalSeconds = Math.floor(totalFrames / 24);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(minutes)}:${p(seconds)}:${p(frames)}`;
}

/* ------------------------------------------------------------------ */
/*  CutscenePlayer                                                     */
/* ------------------------------------------------------------------ */

export class CutscenePlayer {
  private readonly callbacks: CutsceneCallbacks;

  private readonly root: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly kickerEl: HTMLDivElement;
  private readonly headingEl: HTMLHeadingElement;
  private readonly subtitleEl: HTMLDivElement;
  private readonly lineEl: HTMLParagraphElement;
  private readonly fillEl: HTMLDivElement;
  private readonly timeEl: HTMLSpanElement;
  private readonly hintsEl: HTMLSpanElement;
  private readonly rollEl: HTMLSpanElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly fadeEl: HTMLDivElement;

  // stan odtwarzania
  private id: CutsceneId | null = null;
  private scene: SceneDef | null = null;
  private playing = false;
  private paused = false;
  private finishing = false;
  private raf = 0;
  private startTime = 0;
  private currentTime = 0;
  private frozenTime = 0;
  private token = 0;
  private disposed = false;
  private lastFinishAt = 0;
  private lastSpokenLineIndex = -1;

  private readonly timers = new Set<number>();

  // audio
  private audioCtx: AudioContext | null = null;
  private audioMaster: GainNode | null = null;
  private audioNodes: AudioScheduledSourceNode[] = [];

  constructor(callbacks: CutsceneCallbacks = {}) {
    this.callbacks = callbacks;
    injectStyles();

    this.root = document.createElement('div');
    this.root.className = 'sz-cutscene';
    this.root.hidden = true;
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = `
      <div class="sz-cs-bar sz-cs-bar-top"></div>
      <div class="sz-cs-bar sz-cs-bar-bot"></div>
      <div class="sz-cs-grade"></div>
      <div class="sz-cs-paused-badge" aria-live="polite">PAUZA · NACIŚNIJ [P], ABY WZNOWIĆ</div>
      <div class="sz-cs-title">
        <div class="sz-cs-kicker"></div>
        <h2 class="sz-cs-h"></h2>
        <div class="sz-cs-sub"></div>
        <div class="sz-cs-rule"></div>
      </div>
      <div class="sz-cs-subs" aria-live="polite"><p class="sz-cs-line"></p></div>
      <div class="sz-cs-controls">
        <button type="button" class="sz-cs-ctrl sz-cs-next" tabindex="-1">
          <kbd>SPACJA</kbd><span>Następny napis</span>
        </button>
        <button type="button" class="sz-cs-ctrl sz-cs-pause" tabindex="-1">
          <kbd>P</kbd><span class="sz-cs-pause-label">Pauza</span>
        </button>
        <button type="button" class="sz-cs-ctrl sz-cs-skip" tabindex="-1">
          <kbd>ESC</kbd><span>Pomiń</span>
        </button>
      </div>
      <div class="sz-cs-rail" aria-hidden="true">
        <span class="sz-cs-time">00:00:00 / 00:35:00</span>
        <div class="sz-cs-progress"><div class="sz-cs-progress-fill"></div></div>
        <span class="sz-cs-hints">[SPACJA] Następny · [P] Pauza · [ESC] Pomiń</span>
        <span class="sz-cs-roll">TAŚMA 35 mm · ROLKA 1</span>
      </div>
      <div class="sz-cs-fade" aria-hidden="true"></div>
    `;
    document.body.appendChild(this.root);

    this.titleEl = this.root.querySelector('.sz-cs-title') as HTMLDivElement;
    this.kickerEl = this.root.querySelector('.sz-cs-kicker') as HTMLDivElement;
    this.headingEl = this.root.querySelector('.sz-cs-h') as HTMLHeadingElement;
    this.subtitleEl = this.root.querySelector('.sz-cs-sub') as HTMLDivElement;
    this.lineEl = this.root.querySelector('.sz-cs-line') as HTMLParagraphElement;
    this.fillEl = this.root.querySelector('.sz-cs-progress-fill') as HTMLDivElement;
    this.timeEl = this.root.querySelector('.sz-cs-time') as HTMLSpanElement;
    this.hintsEl = this.root.querySelector('.sz-cs-hints') as HTMLSpanElement;
    this.rollEl = this.root.querySelector('.sz-cs-roll') as HTMLSpanElement;
    this.nextBtn = this.root.querySelector('.sz-cs-next') as HTMLButtonElement;
    this.pauseBtn = this.root.querySelector('.sz-cs-pause') as HTMLButtonElement;
    this.skipBtn = this.root.querySelector('.sz-cs-skip') as HTMLButtonElement;
    this.fadeEl = this.root.querySelector('.sz-cs-fade') as HTMLDivElement;

    this.nextBtn.addEventListener('click', this.onNextLineClick);
    this.pauseBtn.addEventListener('click', this.onPauseClick);
    this.skipBtn.addEventListener('click', this.onSkipClick);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUpCapture, true);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /* ---------------------------- API publiczne ---------------------------- */

  play(id: CutsceneId): void {
    if (this.disposed) return;
    if (this.playing) this.stop();

    const scene = SCENES[id];
    if (!scene) return;

    this.clearTimers();
    this.id = id;
    this.playing = true;
    this.paused = false;
    this.finishing = false;
    this.scene = scene;
    this.currentTime = 0;
    this.frozenTime = 0;
    this.lastSpokenLineIndex = -1;
    voiceSynth.stop();

    // DOM
    this.kickerEl.textContent = scene.kicker;
    this.headingEl.textContent = scene.title;
    this.subtitleEl.textContent = scene.subtitle;
    this.lineEl.textContent = '';
    this.lineEl.style.opacity = '0';
    this.titleEl.style.opacity = '0';
    this.titleEl.style.transform = 'translate3d(0, 12px, 0)';
    this.fillEl.style.width = '0%';
    this.fadeEl.style.opacity = '1';
    this.timeEl.textContent = `00:00:00 / ${fmtTimecode(scene.duration)}`;
    this.hintsEl.textContent = '[SPACJA] Następny · [P] Pauza · [ESC] Pomiń';
    this.rollEl.textContent = `TAŚMA 35 mm · ROLKA ${scene.rollNumber} · NAPIS 1/${scene.lines.length}`;
    this.setControlsDisabled(false);
    this.syncPauseUi();

    this.root.hidden = false;
    this.root.setAttribute('aria-hidden', 'false');
    this.root.classList.remove('sz-on', 'sz-out', 'sz-finishing', 'sz-paused');
    void this.root.offsetWidth;
    this.root.classList.add('sz-on');

    // silnik startuje synchronicznie w geście użytkownika (autoplay policy + pierwsza klatka kamery)
    this.callbacks.onStart?.(id, scene.duration);
    this.startAudio(scene.drone);

    this.startTime = performance.now();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.token++;
    this.teardown(false);
  }

  isPlaying(): boolean {
    return this.playing;
  }

  isPaused(): boolean {
    return this.playing && this.paused;
  }

  togglePause(): void {
    if (!this.playing || this.finishing) return;
    this.paused = !this.paused;
    if (this.paused) {
      voiceSynth.stop();
    } else {
      this.startTime = performance.now() - this.currentTime * 1000;
    }
    this.syncPauseUi();
    this.setAudioPausedGain(this.paused);
  }

  advanceSubtitle(): void {
    if (!this.playing || this.finishing || !this.scene) return;
    const { lines, duration } = this.scene;

    voiceSynth.stop();

    // Wznów, jeśli było zapauzowane, żeby płynnie przejść do kolejnego napisu
    if (this.paused) {
      this.paused = false;
      this.syncPauseUi();
      this.setAudioPausedGain(false);
    }

    // Znajdź najbliższy napis zaczynający się po bieżącym czasie (z małym marginesem)
    const nextLine = lines.find((ln) => ln.start > this.currentTime + 0.12);
    if (nextLine) {
      // Skocz lekko w fazę wejścia kolejnego napisu (czytelny natychmiast)
      this.lastSpokenLineIndex = -1;
      this.currentTime = Math.min(duration - 0.1, nextLine.start + 0.18);
      this.startTime = performance.now() - this.currentTime * 1000;
      return;
    }

    // Jesteśmy już na ostatnim napisie — łagodnie zakończ scenę
    this.finish(this.currentTime, false);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.nextBtn.removeEventListener('click', this.onNextLineClick);
    this.pauseBtn.removeEventListener('click', this.onPauseClick);
    this.skipBtn.removeEventListener('click', this.onSkipClick);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUpCapture, true);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.root.remove();
  }

  /* ------------------------------ zdarzenia ------------------------------ */

  private readonly onNextLineClick = (): void => {
    this.advanceSubtitle();
  };

  private readonly onPauseClick = (): void => {
    this.togglePause();
  };

  private readonly onSkipClick = (): void => {
    if (!this.playing || this.finishing) return;
    this.finish(this.currentTime, false);
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.playing) return;
    // Podczas cut-scenki żaden skrót gry nie może wyciec pod spód.
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    if (this.finishing) return;

    if (e.code === 'Escape' || e.key === 'Escape' || e.key === 'Esc') {
      this.finish(this.currentTime, false);
      return;
    }
    if (e.code === 'KeyP' || e.key === 'p' || e.key === 'P') {
      if (!e.repeat) this.togglePause();
      return;
    }
    if (e.code === 'Space' || e.key === ' ' || e.code === 'Enter' || e.code === 'ArrowRight') {
      if (!e.repeat) this.advanceSubtitle();
    }
  };

  private readonly onKeyUpCapture = (e: KeyboardEvent): void => {
    // SPACJA lub ESC puszczone tuż po zakończeniu nie mogą „kliknąć” czegokolwiek w grze pod spodem
    if (
      !this.playing &&
      (e.code === 'Space' || e.key === ' ' || e.code === 'Escape' || e.code === 'KeyP')
    ) {
      if (performance.now() - this.lastFinishAt < 900) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  };

  private readonly onVisibility = (): void => {
    if (!document.hidden && this.playing && !this.finishing && !this.paused) {
      this.startTime = performance.now() - this.currentTime * 1000;
    }
  };

  /* ------------------------------- pętla --------------------------------- */

  private readonly frame = (now: number): void => {
    if (!this.playing || !this.scene) return;
    const scene = this.scene;
    const id = this.id;
    if (!id) return;

    let t: number;
    if (this.finishing) {
      t = this.frozenTime;
    } else if (this.paused) {
      t = this.currentTime;
    } else {
      // okolica następnego ujęcia jeszcze powstaje pod planszą: zegar sceny stoi
      if (this.callbacks.hold?.()) this.startTime = now - this.currentTime * 1000;
      t = Math.max(0, (now - this.startTime) / 1000);
      if (t >= scene.duration) t = scene.duration;
    }
    this.currentTime = t;
    const p = clamp(t / scene.duration, 0, 1);

    this.updateDom(scene, t, p);
    this.callbacks.onTick?.(id, t, scene.duration);

    if (!this.finishing && !this.paused && t >= scene.duration) {
      this.finish(scene.duration, true);
    }
    if (this.playing) this.raf = requestAnimationFrame(this.frame);
  };

  private updateDom(scene: SceneDef, t: number, p: number): void {
    const titleEnd = Math.min(scene.titleEnd, TITLE_END);
    const tIn = smooth01((t - TITLE_START) / 0.75);
    const tOut = 1 - smooth01((t - (titleEnd - 0.9)) / 0.9);
    const titleA = tIn * tOut;
    this.titleEl.style.opacity = titleA.toFixed(3);
    if (titleA > 0.001) {
      const shift = (1 - tIn) * 12 - (1 - tOut) * 8;
      this.titleEl.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0)`;
    }

    let active: NarratorLine | null = null;
    let activeIdx = 0;
    let alpha = 0;
    for (let i = 0; i < scene.lines.length; i++) {
      const ln = scene.lines[i];
      if (t >= ln.start && t <= ln.end) {
        active = ln;
        activeIdx = i + 1;
        alpha = this.paused
          ? 1
          : Math.min(1, (t - ln.start) / 0.55, (ln.end - t) / 0.55);
        break;
      }
    }

    if (active) {
      if (this.lineEl.textContent !== active.text) this.lineEl.textContent = active.text;
      this.lineEl.style.opacity = smooth01(alpha).toFixed(3);
      const rollText = `TAŚMA 35 mm · ROLKA ${scene.rollNumber} · NAPIS ${activeIdx}/${scene.lines.length}`;
      if (this.rollEl.textContent !== rollText) this.rollEl.textContent = rollText;
      if (!this.paused && !this.finishing && this.lastSpokenLineIndex !== activeIdx) {
        this.lastSpokenLineIndex = activeIdx;
        voiceSynth.speak(active.text, scene.id === 'monolith' ? 'monolith' : 'cutscene');
      }
    } else if (!this.paused) {
      this.lineEl.style.opacity = '0';
    }

    // czarny fade-in (0.85 s) / fade-out (0.85 s)
    if (!this.finishing) {
      const fadeIn = smooth01(t / (FADE_MS / 1000));
      const fadeOut = smooth01((scene.duration - t) / (FADE_MS / 1000));
      this.fadeEl.style.opacity = (1 - Math.min(fadeIn, fadeOut)).toFixed(3);
    }

    this.fillEl.style.width = `${(p * 100).toFixed(2)}%`;
    const text = `${fmtTimecode(t)} / ${fmtTimecode(scene.duration)}`;
    if (this.timeEl.textContent !== text) this.timeEl.textContent = text;
  }

  private setControlsDisabled(disabled: boolean): void {
    this.nextBtn.disabled = disabled;
    this.pauseBtn.disabled = disabled;
    this.skipBtn.disabled = disabled;
  }

  private syncPauseUi(): void {
    this.root.classList.toggle('sz-paused', this.paused);
    this.pauseBtn.classList.toggle('is-active', this.paused);
    const label = this.pauseBtn.querySelector('.sz-cs-pause-label');
    if (label) label.textContent = this.paused ? 'Wznów' : 'Pauza';
  }

  /* ------------------------------ zakończenie ---------------------------- */

  private finish(atTime: number, natural: boolean): void {
    if (!this.playing || this.finishing) return;
    this.finishing = true;
    this.paused = false;
    this.syncPauseUi();
    this.frozenTime = this.scene ? clamp(atTime, 0, this.scene.duration) : 0;
    this.lastFinishAt = performance.now();
    this.lastSpokenLineIndex = -1;
    voiceSynth.stop();

    this.fadeOutAudio(0.55);
    this.setControlsDisabled(true);
    this.root.classList.add('sz-finishing');
    this.root.setAttribute('aria-hidden', 'true');

    this.later(() => this.teardown(true), natural ? 140 : FADE_MS + 40);
  }

  private teardown(notify: boolean): void {
    const wasPlaying = this.playing;
    this.playing = false;
    this.paused = false;
    this.finishing = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.clearTimers();
    this.stopAudio();
    this.lastSpokenLineIndex = -1;
    voiceSynth.stop();

    this.root.classList.remove('sz-on', 'sz-out', 'sz-finishing', 'sz-paused');
    this.root.hidden = true;
    this.root.setAttribute('aria-hidden', 'true');
    this.setControlsDisabled(false);
    this.syncPauseUi();

    const id = this.id;
    this.scene = null;
    this.id = null;

    if (notify && wasPlaying && id) {
      this.callbacks.onEnd?.(id);
    }
  }

  private later(fn: () => void, ms: number): void {
    const handle = window.setTimeout(() => {
      this.timers.delete(handle);
      fn();
    }, ms);
    this.timers.add(handle);
  }

  private clearTimers(): void {
    for (const h of this.timers) clearTimeout(h);
    this.timers.clear();
  }

  /* -------------------------------- Audio -------------------------------- */

  private startAudio(baseFreq: number): void {
    this.stopAudio();
    if (audioEngine.isMuted) return;
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.audioCtx = ctx;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      const now = ctx.currentTime;

      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      this.audioMaster = master;

      const track = <T extends AudioScheduledSourceNode>(node: T): T => {
        this.audioNodes.push(node);
        return node;
      };

      // --- niski kinowy dron ---
      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 260;
      droneFilter.Q.value = 0.6;

      const droneGain = ctx.createGain();
      droneGain.gain.setValueAtTime(0.0001, now);
      droneGain.gain.linearRampToValueAtTime(0.5, now + 2.4);
      droneFilter.connect(droneGain);
      droneGain.connect(master);

      const specs: Array<[number, OscillatorType, number]> = [
        [baseFreq, 'sine', 0.5],
        [baseFreq * 0.5, 'sine', 0.34],
        [baseFreq * 1.5 + 0.37, 'triangle', 0.15],
        [baseFreq * 2.005, 'sine', 0.2],
        [baseFreq * 3.01, 'sine', 0.05],
      ];
      for (const [freq, type, gain] of specs) {
        const osc = track(ctx.createOscillator());
        osc.type = type;
        osc.frequency.value = freq;
        const og = ctx.createGain();
        og.gain.value = gain;
        const lfo = track(ctx.createOscillator());
        lfo.type = 'sine';
        lfo.frequency.value = 0.06 + (freq % 7) * 0.012;
        const lg = ctx.createGain();
        lg.gain.value = gain * 0.34;
        lfo.connect(lg);
        lg.connect(og.gain);
        osc.connect(og);
        og.connect(droneFilter);
        osc.start(now);
        lfo.start(now);
      }

      const flfo = track(ctx.createOscillator());
      flfo.type = 'sine';
      flfo.frequency.value = 0.045;
      const flg = ctx.createGain();
      flg.gain.value = 85;
      flfo.connect(flg);
      flg.connect(droneFilter.frequency);
      flfo.start(now);

      // --- szum projektora 35 mm (brązowy szum + fluktuacja 24 Hz) ---
      const noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < nd.length; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.86 + white * 0.14;
        nd[i] = last * 1.6;
      }
      const noise = track(ctx.createBufferSource());
      noise.buffer = noiseBuf;
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.55;
      const ng = ctx.createGain();
      ng.gain.value = 0.05;
      const flut = track(ctx.createOscillator());
      flut.type = 'square';
      flut.frequency.value = 24;
      const flutG = ctx.createGain();
      flutG.gain.value = 0.018;
      flut.connect(flutG);
      flutG.connect(ng.gain);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(master);
      noise.start(now);
      flut.start(now);

      // --- trzask klapki projektora: 24 kliknięcia na sekundę w pętli ---
      const clickRate = 24;
      const clickBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const cd = clickBuf.getChannelData(0);
      const clickLen = Math.floor(ctx.sampleRate * 0.007);
      for (let c = 0; c < clickRate; c++) {
        const startI = Math.floor((c / clickRate) * ctx.sampleRate);
        const amp = c % 2 === 0 ? 0.85 : 0.5;
        for (let i = 0; i < clickLen && startI + i < cd.length; i++) {
          const env = Math.exp(-i / (clickLen * 0.2));
          cd[startI + i] += (Math.random() * 2 - 1) * env * amp * (1 - i / clickLen);
        }
      }
      const clicks = track(ctx.createBufferSource());
      clicks.buffer = clickBuf;
      clicks.loop = true;
      const chp = ctx.createBiquadFilter();
      chp.type = 'highpass';
      chp.frequency.value = 1400;
      const cg = ctx.createGain();
      cg.gain.value = 0.045;
      clicks.connect(chp);
      chp.connect(cg);
      cg.connect(master);
      clicks.start(now);

      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(0.55, now + 1.4);
    } catch (err) {
      console.warn('[CutscenePlayer] Web Audio niedostępne — cut-scenka bez dźwięku.', err);
      this.stopAudio();
    }
  }

  private setAudioPausedGain(paused: boolean): void {
    const ctx = this.audioCtx;
    const master = this.audioMaster;
    if (!ctx || !master) return;
    try {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
      master.gain.linearRampToValueAtTime(paused ? 0.16 : 0.55, now + 0.25);
    } catch {
      /* ignore */
    }
  }

  private fadeOutAudio(seconds: number): void {
    const ctx = this.audioCtx;
    const master = this.audioMaster;
    if (!ctx || !master) {
      this.stopAudio();
      return;
    }
    try {
      const now = ctx.currentTime;
      const g = master.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(g.value, 0.0001), now);
      g.linearRampToValueAtTime(0.0001, now + seconds);
    } catch {
      /* ignore */
    }
    this.later(() => {
      if (this.audioCtx === ctx) this.stopAudio();
    }, Math.ceil(seconds * 1000) + 90);
  }

  private stopAudio(): void {
    const ctx = this.audioCtx;
    const nodes = this.audioNodes;
    this.audioCtx = null;
    this.audioMaster = null;
    this.audioNodes = [];
    for (const n of nodes) {
      try {
        n.stop();
      } catch {
        /* już zatrzymany */
      }
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    }
    if (ctx) {
      try {
        void ctx.close().catch(() => undefined);
      } catch {
        /* ignore */
      }
    }
  }
}

function injectStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}
