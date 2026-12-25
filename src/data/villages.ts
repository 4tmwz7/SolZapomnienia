/**
 * villages.ts — osiem wsi województwa: układ ulic, działki, miejsce, dla którego warto przyjechać,
 * mieszkańcy i ich sprawy. Bez importów, bo z tych danych korzysta teren (cykliczne importy).
 * Współrzędne `l*` są lokalne: x na wschód, z na południe, środek wsi w (0, 0). Każda główna ulica
 * zaczyna się w (−130, 0) i kończy w (130, 0), bo tam dochodzą drogi polne. Taras ma 130 m promienia.
 */

export type VillageId = 'kamionka' | 'lipowiec' | 'borki' | 'zarzecze' | 'brzozowka' | 'jodlow' | 'solny_dol' | 'podgorze';
type P2 = readonly [number, number];

export interface VillageChoice { text: string; to: string | null; set?: string; need?: string; not?: string }
export interface VillageNode { text: string; choices: VillageChoice[] }
export interface VillagePerson {
  id: string;
  name: string;
  role: string;
  coat: string;
  accent: string;
  at: P2;
  /** w którą stronę patrzy (radiany, 0 = południe) */
  yaw: number;
  sit?: boolean;
  /** pierwszy węzeł; wygrywa ostatni, którego flaga jest ustawiona */
  start: ReadonlyArray<readonly [flag: string | null, node: string]>;
  nodes: Record<string, VillageNode>;
}
export interface VillagePlan {
  id: VillageId;
  name: string;
  x: number;
  z: number;
  /** jedno zdanie na mapę i do kroniki wsi */
  motto: string;
  streets: ReadonlyArray<ReadonlyArray<P2>>;
  chapel: P2;
  well: P2;
  /** koła bez domów: atrakcja, warsztaty */
  zones: ReadonlyArray<readonly [number, number, number]>;
  /** pojedyncze drzewa: gatunek i miejsce */
  trees: ReadonlyArray<readonly ['lipa' | 'wierzba' | 'swierk' | 'brzoza' | 'jablon', number, number, number]>;
  /** gdzie stoi gracz, żeby zagrać */
  fun: P2;
  funLabel: string;
  funSub: string;
  people: VillagePerson[];
}

/** Flagi wsi: `sprawa` (przyjęta), `gotowe` (zadanie wykonane), `glos` (nagrany na taśmę). */
export const villageFlag = (id: VillageId, what: 'sprawa' | 'gotowe' | 'glos'): string => `wies_${id}_${what}`;

const c = (text: string, to: string | null, more: Omit<VillageChoice, 'text' | 'to'> = {}): VillageChoice => ({ text, to, ...more });
const n = (text: string, ...choices: VillageChoice[]): VillageNode => ({ text, choices });
const BYE = c('[Idź dalej.]', null);

export const VILLAGES: ReadonlyArray<VillagePlan> = [
  {
    id: 'kamionka', name: 'Kamionka', x: -5200, z: -2000,
    motto: 'Targ na rynku i nagrobek, którego nikt nie zamawiał',
    streets: [
      [[-130, 0], [-76, 7], [-30, 0]],
      [[-30, -22], [30, -22], [30, 22], [-30, 22], [-30, -22]],
      [[30, 0], [76, -7], [130, 0]],
      [[0, -22], [8, -68], [-4, -112]],
      [[0, 22], [-10, 68], [6, 112]],
    ],
    chapel: [-21, -46], well: [17, 10], zones: [[31, -46, 14], [0, 0, 24]],
    trees: [['lipa', -21.5, -12.5, 0.95], ['lipa', -21.5, 12, 1.05], ['lipa', 21.6, 13, 0.9], ['lipa', 22, -13.6, 1], ['lipa', 0, 15.4, 0.8], ['wierzba', -40, -20, 0.9]],
    fun: [-6, 4.6], funLabel: 'Targ w Kamionce', funSub: 'Skrzynka mosiężnych liter · targuj się',
    people: [
      {
        id: 'bronislaw', name: 'Bronisław Szot', role: 'Kamieniarz', coat: '#6d6a62', accent: '#d9d2bd', at: [27, -36], yaw: 0.4,
        start: [[null, 'a'], ['wies_kamionka_sprawa', 'czeka'], ['wies_kamionka_gotowe', 'litery'], ['wies_kamionka_glos', 'po']],
        nodes: {
          a: n('Proszę nie siadać na tym czarnym. To nie ławka. Granit, polerowany, termin był na listopad sześćdziesiątego drugiego. Zaliczka wpłacona, kwit jest. Nazwiska nie ma. Klient powiedział: „Wpisze pan później”, i wyszedł.',
            c('I nie wrócił?', 'b'), c('Może nie ma czego wpisywać.', 'c')),
          b: n('Wracał. Co rok. Stawał tu, gdzie pan, czytał pustą tablicę od góry do dołu i mówił, że ładnie wyszło. Potem przestał. Dwadzieścia pięć lat odkurzam cudzy brak nazwiska.',
            c('Pomogę panu to skończyć.', 'd', { set: 'wies_kamionka_sprawa' }), BYE),
          c: n('Zawsze jest co. Mój ojciec mówił: nie ma pustych nagrobków, są leniwi kamieniarze. Tylko że litery sprzedałem na targu, kiedy przestałem wierzyć, że się przydadzą. Zenobia ma całą skrzynkę. Mosiężne.',
            c('Odkupię je od niej.', 'd', { set: 'wies_kamionka_sprawa' }), BYE),
          d: n('Zenobia nie sprzedaje. Zenobia się targuje. To dwie różne rzeczy i lepiej, żeby pan o tym wiedział, zanim zapyta o cenę. Proszę patrzeć jej na brwi.', BYE),
          czeka: n('Bez liter nie zacznę. Dłuto mam ostre, rękę spokojną, a słowa ani jednego.', BYE),
          litery: n('[Wysypuje litery na płytę i układa je bez pośpiechu, jak ktoś, kto wie od dawna.] B. R. O… Proszę, starczyło. Wie pan, kto wpłacił zaliczkę? Sam sobie ją wpisałem do kwitu. Charakter pisma mój. Ojciec tu wtedy stał i czytał. Zamówił, a ja zapomniałem dla kogo.',
            c('Jak miał na imię?', 'imie')),
          imie: n('Bronisław. Tak samo jak ja. Dlatego nie pytałem, myślałem, że to o mnie. [Uderza dłutem raz, równo.] Niech pan nagra ten dźwięk. To jest jego nazwisko, tylko od strony kamienia.',
            c('[Nagraj głos na kasetę dla Sowy.]', 'po', { set: 'wies_kamionka_glos' })),
          po: n('Stoi prosto, w pionie sprawdzałem trzy razy. Wczoraj ktoś zostawił przy nim jabłko. Nie wiem kto. Na targu mówią, że wszyscy.', BYE),
        },
      },
      {
        id: 'zenobia', name: 'Zenobia Wrona', role: 'Handel obwoźny i stacjonarny', coat: '#8a3a4a', accent: '#f0c24a', at: [-6, 1.4], yaw: 0,
        start: [[null, 'a'], ['wies_kamionka_gotowe', 'po']],
        nodes: {
          a: n('Czajnik z gwizdkiem, czajnik bez gwizdka, sam gwizdek. Pan z miasta? To drożej. Pan nie z miasta? To też drożej, bo skąd pan wie, że taniej się da.',
            c('Szukam mosiężnych liter.', 'b'), c('Kto tu najwięcej kupuje?', 'd'), BYE),
          b: n('A, ta skrzynka. Komplet, brakuje jednego „Ż”, ale kto dziś umiera na „Ż”. Cena jest na dnie skrzynki. Dno pokażę, jak się dogadamy. Pan stanie tu, przed ladą, i zaczniemy po bożemu.', BYE),
          d: n('Ci, co mają najmniej. Kupują, oddają i kupują z powrotem. To się nazywa obrót. W Solnogrodzie mają na to cały budynek.', BYE),
          po: n('Oszukał mnie pan, przyznaję. Uczciwie i z wyczuciem. Rzadko się dziś spotyka.', BYE),
        },
      },
    ],
  },
  {
    id: 'lipowiec', name: 'Lipowiec', x: 2600, z: -10500,
    motto: 'Remiza, w której oberek urwał się w pół taktu',
    streets: [
      [[-130, 0], [-90, 8], [-45, 30], [0, 36], [45, 26], [88, 4], [130, 0]],
      [[0, 36], [-4, -4], [-34, -48], [-60, -104]],
      [[45, 26], [54, 70], [36, 114]],
    ],
    chapel: [-34, 2], well: [18, 15], zones: [[34, -20, 21]],
    trees: [['lipa', 8, -2, 1.3], ['lipa', 12, 8, 1.15], ['lipa', 52, -20, 1.2], ['lipa', 18, -32, 1.25], ['lipa', -14, 22, 1.1], ['lipa', -26, 20, 1.2], ['lipa', -46, 12, 1.15]],
    fun: [30, -4.5], funLabel: 'Potańcówka w remizie', funSub: 'Oberek do końca · tańcz strzałkami',
    people: [
      {
        id: 'genowefa', name: 'Genowefa Lis', role: 'Siedzi pod ścianą', coat: '#5a4a7a', accent: '#e8c8d0', at: [22.4, -7], yaw: -0.5, sit: true,
        start: [[null, 'a'], ['wies_lipowiec_sprawa', 'czeka'], ['wies_lipowiec_gotowe', 'taniec'], ['wies_lipowiec_glos', 'po']],
        nodes: {
          a: n('Wolne, wolne, proszę siadać. Ja tylko pilnuję miejsca. Mój poszedł po oranżadę. W sześćdziesiątym drugim, w listopadzie. Grali oberka, zgasło światło, a on powiedział: „Zaraz wracam, Gienia, nie tańcz z nikim”.',
            c('I nie tańczyła pani z nikim?', 'b'), c('Dokąd poszedł?', 'd')),
          b: n('Słowo to słowo. Tylko że muzyka też stanęła. Walenty odłożył harmonię w połowie taktu i nikt tego oberka do dziś nie skończył. Ja nie jestem uparta. Ja czekam na koniec utworu.',
            c('Skończmy go. Zatańczy pani?', 'e', { set: 'wies_lipowiec_sprawa' }), BYE),
          d: n('Na nocną. Pan zna tę zmianę, wszyscy ją znają, jedenastu ich było. Nazwiska nie powiem, bo pan je i tak zobaczy na ścianie, a ja wolę je mówić po swojemu.',
            c('Zatańczy pani ze mną do końca tego oberka?', 'e', { set: 'wies_lipowiec_sprawa' }), BYE),
          e: n('Z panem? [Długo ogląda buty hydrologa.] W gumowcach. No dobrze. On by się śmiał. Proszę powiedzieć Walentemu, żeby zagrał od miejsca, gdzie przerwał. On wie, od którego.', BYE),
          czeka: n('Walenty stoi przy drzwiach i udaje, że stroi. Dwadzieścia pięć lat stroi.', BYE),
          taniec: n('[Poprawia włosy obiema rękami.] Słyszał pan? Skończyło się. Ostatni akord, normalnie, jak drzwi. Teraz mogę powiedzieć: poszedł po oranżadę i nie wrócił. Widzi pan? Całe zdanie. Pierwszy raz mi się udało do kropki.',
            c('[Nagraj głos na kasetę dla Sowy.]', 'po', { set: 'wies_lipowiec_glos' })),
          po: n('Wolne, proszę siadać. Już nie pilnuję. Tak sobie siedzę, bo lubię patrzeć, jak młodzi depczą sobie po nogach.', BYE),
        },
      },
      {
        id: 'walenty', name: 'Walenty Cichy', role: 'Harmonista OSP', coat: '#2f4a6a', accent: '#c23a2e', at: [37.2, -5.4], yaw: 0.2,
        start: [[null, 'a'], ['wies_lipowiec_sprawa', 'gramy'], ['wies_lipowiec_gotowe', 'po']],
        nodes: {
          a: n('Gram na weselach, stypach i ćwiczeniach przeciwpożarowych. Repertuar ten sam, zmienia się tempo. Oberka nie gram. Proszę nie pytać, i tak każdy pyta.',
            c('Dlaczego nie oberka?', 'b'), BYE),
          b: n('Bo go nie skończyłem, a zaczynać drugi raz to jak budzić kogoś, żeby zapytać, czy śpi. Niech pan porozmawia z Gienią. Siedzi pod ścianą. Zawsze siedzi pod ścianą.', BYE),
          gramy: n('Gienia się zgodziła? [Rozpina miech, ręce mu drżą.] To od czternastego taktu. Pan pilnuje nóg, ja pilnuję reszty.', BYE),
          po: n('Zagrałem ostatni akord i patrzę, a palce same szukają następnego. Teraz to już muszę się nauczyć czegoś nowego. Może walca. Walc się nigdy nie kończy, tylko ludzie wychodzą.', BYE),
        },
      },
    ],
  },
  {
    id: 'borki', name: 'Borki', x: -8500, z: 5200,
    motto: 'Staw pośrodku wsi, a na dnie sygnaturka',
    streets: [
      [[-130, 0], [-88, -5], [-47, 0]],
      [[-47, 0], [-34, -29], [0, -41], [34, -29], [47, 0], [34, 29], [0, 41], [-34, 29], [-47, 0]],
      [[47, 0], [88, 5], [130, 0]],
      [[34, -29], [54, -62], [86, -88]],
      [[-34, 29], [-54, 62], [-86, 88]],
    ],
    chapel: [66, -30], well: [-62, 26], zones: [[0, 0, 31], [-64, -34, 13]],
    trees: [['wierzba', -27.5, 12, 1.15], ['wierzba', -23, -19.5, 1.25], ['wierzba', 13, -28.6, 1.05], ['wierzba', 29.6, -9, 1.2], ['wierzba', 24, 18.6, 1.1], ['jablon', -76, -36, 1], ['jablon', -56, -42, 0.9]],
    fun: [0, 29.5], funLabel: 'Staw w Borkach', funSub: 'Wędka z leszczyny · łów',
    people: [
      {
        id: 'florian', name: 'Florian Kaczor', role: 'Rybak bez łodzi', coat: '#4a5a3a', accent: '#c9b46a', at: [5, 30], yaw: 3.1, sit: true,
        start: [[null, 'a'], ['wies_borki_sprawa', 'czeka'], ['wies_borki_gotowe', 'dzwon'], ['wies_borki_glos', 'po']],
        nodes: {
          a: n('Ciii. Bierze. …Nie, to dzwoni. W czterdziestym czwartym utopiliśmy tu sygnaturkę z kaplicy, żeby jej nie wzięli na armaty. Zamoczyliśmy na tydzień. Potem każdy myślał, że ktoś inny pamięta, w którym miejscu.',
            c('I dzwoni pod wodą?', 'b'), c('Dlaczego jej nie wyłowiliście?', 'd')),
          b: n('Czternastego listopada. Ryby wtedy nie biorą, tylko słuchają. Kunegunda twierdzi, że to pszczoły. A pszczoły w listopadzie śpią, więc proszę samemu ocenić, kto tu bredzi.',
            c('Spróbuję ją złowić.', 'e', { set: 'wies_borki_sprawa' }), BYE),
          d: n('Bo trzeba by przyznać, że zapomnieliśmy. Cała wieś naraz. Wygodniej było mówić, że wojna zabrała. Wojna dużo wzięła, jeden dzwonek więcej, kto by liczył.',
            c('Daj wędkę. Spróbuję.', 'e', { set: 'wies_borki_sprawa' }), BYE),
          e: n('Leszczynowa, dobra na wszystko oprócz szczupaka i teściowej. Jak spławik pójdzie pod wodę, pan zacina. Potem popuszczać i ciągnąć, popuszczać i ciągnąć. Jak w rozmowie.', BYE),
          czeka: n('Dzwonek nie pójdzie na chleb. Dzwonek pójdzie na cierpliwość. Trzecia sztuka zwykle jest najcięższa.', BYE),
          dzwon: n('[Trzyma sygnaturkę w obu dłoniach jak kaczątko. Uderza ją paznokciem.] Słyszy pan? Czyste „a”. Czterdzieści trzy lata w mule i nie zmieniła zdania. A my zmienialiśmy co zebranie.',
            c('[Nagraj głos na kasetę dla Sowy.]', 'po', { set: 'wies_borki_glos' })),
          po: n('Powiesili ją z powrotem. Dzwoni na dwunastą, a ja o dwunastej wyciągam wędkę, bo nie wypada przeszkadzać. Ryby też to zauważyły.', BYE),
        },
      },
      {
        id: 'kunegunda', name: 'Kunegunda Pasieczna', role: 'Pszczelarka', coat: '#d8cfae', accent: '#e0a030', at: [-57, -29], yaw: 0.6,
        start: [[null, 'a'], ['wies_borki_gotowe', 'po']],
        nodes: {
          a: n('Stój pan. Nie macha się rękami. Pszczoła zapamiętuje twarz, podwórko i krzywdę. Człowiek z tych trzech rzeczy zapamiętuje jedną, i to zwykle nie tę, co trzeba.',
            c('Słyszała pani dzwon w stawie?', 'b'), c('Ma pani miód?', 'd'), BYE),
          b: n('To pszczoły, mówię im to od lat. Mówię tak, bo gdyby powiedzieć, że dzwon, to ktoś by musiał po niego iść. A u nas każdy czeka, aż pójdzie ktoś młodszy. Pan wygląda na młodszego.', BYE),
          d: n('Gryczany. Gorzki jak prawda, ale prawdy się nie smaruje na chleb. Dla pana słoik na wyjezdne, proszę go nie otwierać w samochodzie.', BYE),
          po: n('No i co, dzwon. Przepraszam pszczoły codziennie rano, że na nie zwalałam. Przyjmują. One nie są małostkowe, tylko dokładne.', BYE),
        },
      },
    ],
  },
  {
    id: 'zarzecze', name: 'Zarzecze', x: 12800, z: -9000,
    motto: 'Karczma, w której można odegrać przegrane nazwisko',
    streets: [
      [[-130, 0], [-92, -17], [-52, 10], [-12, -15], [28, 12], [70, -12], [130, 0]],
      [[-12, -15], [-25, -58], [14, -106]],
      [[28, 12], [20, 56], [50, 106]],
    ],
    chapel: [32, -42], well: [44, -20], zones: [[-18, 42, 19]],
    trees: [['swierk', -31, 46, 1.2], ['swierk', -34, 28, 0.9], ['swierk', -2, 47, 1.25], ['swierk', 0, 30, 0.85], ['swierk', 40, -26, 1.1], ['swierk', -60, -20, 1.2], ['brzoza', 50, -4, 1]],
    fun: [-14, 28.6], funLabel: 'Kości w karczmie „Pod Turnią”', funSub: 'Trzy rundy · stawką jest nazwisko',
    people: [
      {
        id: 'ten', name: 'Ten z Ławki', role: 'Nazwiska chwilowo brak', coat: '#7a5a3a', accent: '#efe6d0', at: [-24.5, 28.6], yaw: 3.0, sit: true,
        start: [[null, 'a'], ['wies_zarzecze_sprawa', 'czeka'], ['wies_zarzecze_gotowe', 'kwit'], ['wies_zarzecze_glos', 'po']],
        nodes: {
          a: n('Mówcie „Ten”. Wszyscy mówią. W pięćdziesiątym trzecim przyjechał pan z teczką, w butach nie na te góry. Zagraliśmy w kości. On postawił zegarek, ja nazwisko, bo zegarka nie miałem. No i wiecie, jaki jest dziś dzień, a jak się nazywam, to już nie.',
            c('Nazwiska nie da się przegrać.', 'b'), c('Kto to był, ten pan?', 'd')),
          b: n('Też tak myślałem. A rano poszedłem po rentę i w okienku pytają: „Na kogo?”. Stałem, stałem i wróciłem do karczmy. Kwit leży u Anieli za barem. Podpisany. Hazardu ustrój nie uznaje, a kwity uznaje wszystkie.',
            c('Odegram je.', 'e', { set: 'wies_zarzecze_sprawa' }), BYE),
          d: n('Mówił, że mierniczy, z Instytutu. Mierzył, ile człowiek może oddać za darmo, jak się go grzecznie poprosi. Wszystko zapisywał w kratkę. Zegarek stanął mu przy wyjściu, zapamiętałem, bo się ucieszyłem.',
            c('Odegram to nazwisko.', 'e', { set: 'wies_zarzecze_sprawa' }), BYE),
          e: n('Aniela gra uczciwie i dlatego jest groźna. Rada jedna: nie rzucać wszystkim naraz. Co dobre, trzeba umieć zostawić na stole.', BYE),
          czeka: n('Siedzę. Jakby kto wołał, to nie wiem, czy mnie.', BYE),
          kwit: n('[Czyta kwit, poruszając ustami. Potem jeszcze raz, na głos.] Hyrny. Stanisław Hyrny. O, psiakość. To ja mam brata. Miałem brata! Wołał na mnie „Hyrny, zamknij bramę”. Trzydzieści cztery lata nie wiem, czemu wstaję w nocy i patrzę, czy brama zamknięta.',
            c('[Nagraj głos na kasetę dla Sowy.]', 'po', { set: 'wies_zarzecze_glos' })),
          po: n('Hyrny jestem. Stanisław. Bardzo mi miło, już się przedstawiałem dziś czterem osobom i jednemu psu. Pies też się ucieszył.', BYE),
        },
      },
      {
        id: 'aniela', name: 'Aniela Turnia', role: 'Karczmarka', coat: '#a83a30', accent: '#f4eee0', at: [-14, 30.6], yaw: 3.14,
        start: [[null, 'a'], ['wies_zarzecze_gotowe', 'po']],
        nodes: {
          a: n('Kwaśnica jest, moskole są, łóżek nie ma. Papierosy na zewnątrz, polityka też na zewnątrz, bo mi się od niej mleko warzy.',
            c('Ma pani kwit na cudze nazwisko?', 'b'), c('Co pani o nim myśli?', 'd'), BYE),
          b: n('Mam. Oprawiony, wisi za butelką, żeby go nie bolało. Oddać nie mogę, bo to nie prezent, tylko wygrana. Ale zagrać można zawsze. Kości na stole, do trzech rund, kto weźmie dwie.', BYE),
          d: n('Że karmię go trzydzieści cztery lata i ani razu nie zapytał, ile jest winien. Zeszyt mam gruby. W rubryce „kto” stawiam kreskę. Chciałabym kiedyś wpisać.', BYE),
          po: n('Wpisałam. Na pierwszej stronie, porządnie, z imieniem. A potem cały rachunek przekreśliłam. Rozumie pan, chodziło o rubrykę.', BYE),
        },
      },
    ],
  },
  {
    id: 'brzozowka', name: 'Brzozówka', x: -6000, z: 5500,
    motto: 'Karny, którego nikt nie wykonał od 12 grudnia 1981',
    streets: [
      [[-130, 0], [-48, 0], [48, 0], [130, 0]],
      [[-48, -98], [-48, 0], [-48, 98]],
      [[48, -98], [48, 0], [48, 98]],
    ],
    chapel: [0, -32], well: [-20, -14], zones: [[0, 30, 19], [0, 52, 21], [0, 76, 21]],
    trees: [['brzoza', -10, 97, 1.1], ['brzoza', 9, 98, 1.2], ['brzoza', -15, 96, 0.95], ['brzoza', 15.4, 96, 1], ['brzoza', -12, -20, 1.05], ['brzoza', 14, -34, 1.2], ['brzoza', -14, -48, 1.1], ['brzoza', 6, -52, 1]],
    fun: [0, 72], funLabel: 'Boisko LZS Brzozówka', funSub: 'Rzuty karne · 89. minuta, 1:1',
    people: [
      {
        id: 'staszek', name: 'Stanisław „Ręka” Mazur', role: 'Bramkarz LZS', coat: '#2f6a4a', accent: '#f0d23a', at: [-6.5, 74], yaw: 1.2,
        start: [[null, 'a'], ['wies_brzozowka_sprawa', 'czeka'], ['wies_brzozowka_gotowe', 'koniec'], ['wies_brzozowka_glos', 'po']],
        nodes: {
          a: n('Nie wchodzić na szesnastkę, mecz trwa. Baraż z Borkami, osiemdziesiąta dziewiąta minuta, jeden do jednego i karny dla nas. Sędzia ustawił piłkę, spojrzał na zegarek i poszedł zadzwonić do domu.',
            c('Kiedy to było?', 'b'), c('I co powiedzieli w domu?', 'd')),
          b: n('Dwunastego grudnia osiemdziesiątego pierwszego, w sobotę. W niedzielę rano telefony nie działały i sędzia nie wrócił. Nie odgwizdał. Według przepisów stoimy dalej. Ja stoję, reszta stoi w miarę możliwości.',
            c('Dokończmy to.', 'e', { set: 'wies_brzozowka_sprawa' }), BYE),
          d: n('Tego nie wiemy. Aparat był głuchy. On trzymał słuchawkę, a za oknem jechały suki, jedna za drugą, bez świateł. Wrócił po płaszcz. Po piłkę nie.',
            c('Ktoś musi strzelić tego karnego.', 'e', { set: 'wies_brzozowka_sprawa' }), BYE),
          e: n('Tylko uczciwie! Ja będę bronił naprawdę. Sześć lat czekam i nie po to, żeby się położyć w złą stronę. Pięć strzałów, trzy muszą wpaść. Taką poprawkę wniósł zarząd.', BYE),
          czeka: n('Piłka leży na jedenastce. Pompowana co poniedziałek.', BYE),
          koniec: n('[Siada na linii bramkowej i zdejmuje rękawice, palec po palcu.] Dwa do jednego. Przegrałem… to znaczy my wygraliśmy. Ja jestem nasz! Sześć lat broniłem przeciwko własnej drużynie, bo ktoś musiał stać na bramce, a Borki pojechały autobusem.',
            c('[Nagraj głos i gwizdek na kasetę dla Sowy.]', 'po', { set: 'wies_brzozowka_glos' })),
          po: n('Jesteśmy w okręgówce. Papierowo od osiemdziesiątego drugiego, zaległe mecze gramy co wieczór. Kunegunda z Borek mówi, że żąda rewanżu.', BYE),
        },
      },
      {
        id: 'ola', name: 'Ola Mazur', role: 'Podaje piłki', coat: '#c24a3a', accent: '#ffffff', at: [7.5, 69], yaw: -1.4,
        start: [[null, 'a'], ['wies_brzozowka_gotowe', 'po']],
        nodes: {
          a: n('Jak tata wraca na obiad, to ja stoję za niego. Mama mówi, że mecz się skończył. Tata mówi, że mama nie jest sędzią. Mama mówi, że to się jeszcze okaże.',
            c('Jak go pokonać?', 'b'), BYE),
          b: n('Tata zawsze patrzy na nogi, nie na piłkę. I rzuca się tam, gdzie dostał ostatnio. Ja mu tego nie mówiłam, bo by przestał. Nie patrz mi tak, ja też chcę iść na kolację.', BYE),
          po: n('Tata zjadł obiad o normalnej godzinie. Mama nakryła na trzy osoby i trzy osoby przyszły. Musieliśmy dostawić ziemniaków.', BYE),
        },
      },
    ],
  },
  {
    id: 'jodlow', name: 'Jodłów', x: 7800, z: 14100,
    motto: 'Koniec świata: choinka, której nikt nie rozebrał od 1962',
    streets: [
      [[-130, 0], [-62, 8], [0, 0], [62, -8], [130, 0]],
      [[0, 0], [-34, -52], [-62, -106]],
      [[0, 0], [34, -52], [62, -106]],
      [[0, 0], [10, 54], [-4, 114]],
    ],
    chapel: [-42, 46], well: [-17, 21], zones: [[0, -38, 12], [46, 46, 20]],
    trees: [['swierk', -12, -48, 1.05], ['swierk', 12, -50, 1.15], ['swierk', -8, -56, 1.25], ['swierk', 7, -58, 1.1], ['swierk', 64, 40, 1.2], ['swierk', 30, 58, 1.1], ['swierk', -56, 40, 1.15]],
    fun: [0, -29.5], funLabel: 'Choinka w Jodłowie', funSub: 'Powieś odnalezione bombki',
    people: [
      {
        id: 'rozalia', name: 'Rozalia Gaj', role: 'Leśniczyna', coat: '#3f5a3a', accent: '#d8a84a', at: [4.6, -28.6], yaw: 0.5,
        start: [[null, 'a'], ['wies_jodlow_sprawa', 'czeka'], ['wies_jodlow_gotowe', 'swieci'], ['wies_jodlow_glos', 'po']],
        nodes: {
          a: n('Dojechał pan. To już pan jest dalej niż poczta. Tak, choinka. Tak, wiem, jaki mamy miesiąc. W sześćdziesiątym drugim ubraliśmy ją wcześniej, bo chłopaki z Szybu mieli dostać wolne na Wigilię. Obiecaliśmy, że nie rozbierzemy, póki wszyscy nie usiądą do stołu.',
            c('Dwadzieścia pięć lat?', 'b'), c('Nie wszyscy usiądą.', 'd')),
          b: n('Dwadzieścia pięć igieł na metr rocznie, dosadzamy od dołu. Tylko bombki wiatr rozniósł po wsi. Było osiem, każda od innego domu. Bez nich nie zapalę, bo które miejsce przy stole miałoby być ciemne?',
            c('Znajdę je.', 'e', { set: 'wies_jodlow_sprawa' }), BYE),
          d: n('[Milczy tak długo, że słychać tartak.] Wiem. Ja im co roku stawiam talerze i co roku wiem. Ale zgasić to jest coś, co trzeba zrobić ręką. Ja tej ręki nie mam. Wolałabym najpierw jeszcze raz zapalić.',
            c('Znajdę bombki. Zapalimy.', 'e', { set: 'wies_jodlow_sprawa' }), BYE),
          e: n('Osiem. Patrzeć przy płotach, pod studnią, za kaplicą i na tartaku, wiatr nie ma wyobraźni. Świecą się lekko, bo szkło stare, z Halicza jeszcze.', BYE),
          czeka: n('Proszę wieszać od góry. Od dołu wieszają dzieci, a dzieci u nas zostało jedno.', BYE),
          swieci: n('[Światło odbija się w jej okularach, osiem razy.] Zapaliła się… Widzi pan, ile się zmieści ludzi pod jednym drzewem? Dzisiaj nakryję normalnie. Tyle talerzy, ile nas jest, i jeden więcej. Jeden wystarczy. Dla wszystkich jeden.',
            c('[Nagraj głos na kasetę dla Sowy.]', 'po', { set: 'wies_jodlow_glos' })),
          po: n('Po Trzech Królach rozbierzemy. Postanowione, zapisane u sołtysa. A w grudniu ubierzemy nową. Widzi pan, jaka z nas nowoczesna wieś.', BYE),
        },
      },
      {
        id: 'krzys', name: 'Krzyś', role: 'Jedyne dziecko w Jodłowie', coat: '#c2483a', accent: '#f0e0b0', at: [-5, -27.4], yaw: -0.4,
        start: [[null, 'a'], ['wies_jodlow_gotowe', 'po']],
        nodes: {
          a: n('Ja mam sześć lat i choinka jest starsza. Pani w szkole mówi, że Wigilia jest raz w roku. U nas jest cały czas, tylko prezentów nie ma.',
            c('Widziałeś gdzieś bombki?', 'b'), c('Gdzie masz szkołę?', 'd'), BYE),
          b: n('Jedna jest przy studni. Druga za kościółkiem. Tej na tartaku nie wolno mi ruszać, bo tam piła. Reszty nie powiem, bo sam szukam. Ale możesz znaleźć pierwszy, ja mam krótkie nogi.', BYE),
          d: n('Daleko. Autobus jedzie, dopóki nie zasnę, a potem jeszcze trochę.', BYE),
          po: n('Świeci! Policzyłem, świeci osiem razy, a ja umiem do dwudziestu. Pani Rozalia powiedziała, że teraz będzie normalnie. Zapytałem, czy będą prezenty. Powiedziała, że to właśnie znaczy normalnie.', BYE),
        },
      },
    ],
  },
  {
    id: 'solny_dol', name: 'Solny Dół', x: -9900, z: -7200,
    motto: 'Warzelnia, w której sól przypomina zamiast zapominać',
    streets: [
      [[-130, 0], [-84, 0], [-62, 38], [-22, 60], [22, 60], [62, 38], [84, 0], [130, 0]],
      [[-84, 0], [-40, -16], [40, -16], [84, 0]],
      [[0, -16], [-8, -66], [10, -112]],
    ],
    chapel: [-37, 14], well: [30, 6], zones: [[2, 22, 21]],
    trees: [['lipa', -24, 28, 1], ['lipa', 26, 30, 1.05], ['brzoza', -12, 44, 1], ['brzoza', 16, 46, 1.1], ['wierzba', 44, 12, 1]],
    fun: [0, 5.4], funLabel: 'Warzelnia soli', funSub: 'Panew i palenisko · uwarz solankę',
    people: [
      {
        id: 'ignacy', name: 'Ignacy Topór', role: 'Warzelnik', coat: '#8a7a62', accent: '#ffffff', at: [-6.2, 4.6], yaw: 2.6,
        start: [[null, 'a'], ['wies_solny_dol_sprawa', 'czeka'], ['wies_solny_dol_gotowe', 'sol'], ['wies_solny_dol_glos', 'po']],
        nodes: {
          a: n('Sól jest głupia. Sama z siebie nic nie robi, tylko trzyma, co jej dać. Dali jej w dolinie zapomnienie, to trzyma zapomnienie. My tu dawniej dawaliśmy jej pamięć. Szczypta do chleba i człowiek wiedział, gdzie zostawił klucze.',
            c('A teraz?', 'b'), c('To da się odwrócić?', 'd')),
          b: n('Teraz mi wychodzi raz tak, raz tak. W poniedziałek posoliłem jajko i zapomniałem środy. Przepis miał dziadek, w głowie. Wiem tylko, że chodzi o ogień: nie za wielki, nie za mały i cały czas patrzeć.',
            c('Popatrzę razem z panem.', 'e', { set: 'wies_solny_dol_sprawa' }), BYE),
          d: n('W garnku się da. W rzece to już trzeba większego garnka. Ale od garnka się zaczyna, tak mówił dziadek i miał rację, bo nie pamiętam, żeby się mylił.',
            c('Uwarzmy jedną partię.', 'e', { set: 'wies_solny_dol_sprawa' }), BYE),
          e: n('Ja dolewam, pan pali. Wskazówka ma stać na białym polu. Jak zajdzie na czerwone, solanka gorzknieje i pamięta tylko pretensje.', BYE),
          czeka: n('Ogień się pali, panew stoi, a ja patrzę na jedno i na drugie. We dwóch byłoby po oku na sztukę.', BYE),
          sol: n('[Kładzie kryształek na języku i zamyka oczy.] …Kuchnia. Ceratka w kratkę. Matka mówi: „Ignac, umyj ręce”. Czterdzieści lat jej głosu nie miałem. Wiedziałem, że była, ale jak film bez dźwięku. Proszę nagrywać, szybko, dopóki mam na języku: „Ignac, umyj ręce”.',
            c('[Nagraj głos na kasetę dla Sowy.]', 'po', { set: 'wies_solny_dol_glos' })),
          po: n('Rozdaję po szczypcie. Kolejka stoi do ronda, a ronda nie mamy. Sołtys przypomniał sobie, że jest mi winien krowę.', BYE),
        },
      },
      {
        id: 'marta', name: 'Marta Topór', role: 'Pakuje sól', coat: '#5a7a8a', accent: '#f0ece0', at: [8.4, 4.4], yaw: -2.8,
        start: [[null, 'a'], ['wies_solny_dol_gotowe', 'po']],
        nodes: {
          a: n('Torebki po kilogramie, na nich nadruk „spożywcza”. Tato chciał dopisać „pamiątkowa”, ale w Solnogrodzie by nam to cofnęli. U nich pamiątkowe jest tylko to, czego nie wolno używać.',
            c('Ludzie to kupują?', 'b'), BYE),
          b: n('Kupują i nie pamiętają, że kupili, to wracają. Najgorsze, że biznes idzie dobrze. Tato przez to nie śpi.', BYE),
          po: n('Przyszła wczoraj pani z walizką. Stała, stała i mówi: „Ja tu mieszkałam”. Tato na to: „Pod siódemką, światło zostawiłem”. I naprawdę zostawił.', BYE),
        },
      },
    ],
  },
  {
    id: 'podgorze', name: 'Podgórze', x: 13200, z: -600,
    motto: 'Odpust pod wiatrakiem i miś odłożony w 1959',
    streets: [
      [[-130, 0], [-68, -12], [0, -5], [68, 12], [130, 0]],
      [[-68, -12], [-60, -66], [0, -94], [60, -66], [68, 12]],
      [[0, -5], [32, 50], [20, 112]],
    ],
    chapel: [37, -30], well: [16, -14], zones: [[0, -50, 26], [-28, 40, 16]],
    trees: [['lipa', -24, -46, 1.1], ['lipa', 26, -40, 1.05], ['jablon', -14, -66, 1], ['jablon', 20, -70, 1], ['lipa', -42, 30, 1.1], ['jablon', -40, 50, 1]],
    fun: [-9, -36.6], funLabel: 'Strzelnica odpustowa', funSub: 'Wiatrówka i dziesięć śrutów',
    people: [
      {
        id: 'eugeniusz', name: 'Eugeniusz Strzałka', role: 'Właściciel strzelnicy', coat: '#3a4a7a', accent: '#f0b83a', at: [-13.4, -37.4], yaw: 0.5,
        start: [[null, 'a'], ['wies_podgorze_sprawa', 'czeka'], ['wies_podgorze_gotowe', 'mis'], ['wies_podgorze_glos', 'po']],
        nodes: {
          a: n('Trzy trafienia: kwiatek z bibuły. Pięć: grzebień. Siedem: lusterko z aktorką. Miś jest niedostępny. Miś jest odłożony.',
            c('Dla kogo odłożony?', 'b'), c('Od kiedy?', 'd')),
          b: n('Dla dziewczynki w żółtym płaszczyku. Zabrakło jej jednego strzału i dziesięciu groszy. Powiedziała: „Proszę go nie dawać nikomu, ja przyjdę za rok”. No to nie daję nikomu. Pięćdziesiąty dziewiąty rok to był.',
            c('Wygram go dla niej.', 'e', { set: 'wies_podgorze_sprawa' }), BYE),
          d: n('Dwadzieścia osiem odpustów. Raz mole zjadły mu ucho, doszyłem. Żona mówiła, żeby oddać. Żony już nie ma, a miś jest. Człowiek nie wybiera, co mu zostaje na półce.',
            c('Wygram go dla tej dziewczynki.', 'e', { set: 'wies_podgorze_sprawa' }), BYE),
          e: n('To niech będzie jak wtedy: osiem trafień na dziesięć. Wiatrówka ściąga w lewo, muszka jest po dziadku, a tarcze jeżdżą, bo odpust to nie wojsko.', BYE),
          czeka: n('Osiem na dziesięć. Miś patrzy.', BYE),
          mis: n('No, wygrane. [Zdejmuje misia z półki i nie bardzo wie, jak go trzymać.] Tylko gdzie ja jej teraz… Zaraz. Stefania od pierników zawsze kupuje śrut i nigdy nie strzela. Co roku stoi i patrzy na tę półkę. Panie, ona ma żółtą chustkę.',
            c('Proszę jej go zanieść.', 'oddaj')),
          oddaj: n('[Idzie dziesięć metrów. Trwa to dwadzieścia osiem lat.] …Powiedziała: „Spóźniłam się”. A ja: „Skądże, proszę pani, dopiero otwieramy”. Pan to nagrywa? To dobrze. Bo ja nie powtórzę, głos mi siadł.',
            c('[Nagraj głos na kasetę dla Sowy.]', 'po', { set: 'wies_podgorze_glos' })),
          po: n('Półka pusta. Wie pan, ile jest miejsca na pustej półce? Postawiłem tam herbatę. Dwie szklanki.', BYE),
        },
      },
      {
        id: 'stefania', name: 'Stefania Miodek', role: 'Pierniki i serca', coat: '#8a5a3a', accent: '#f2d23c', at: [9.6, -38.4], yaw: -0.4,
        start: [[null, 'a'], ['wies_podgorze_gotowe', 'po']],
        nodes: {
          a: n('Serca z lukrem, napis dowolny do dwunastu liter. „Kocham Cię” mieści się od zawsze, „Przepraszam” też. Więcej ludziom do życia nie potrzeba.',
            c('Strzela pani czasem?', 'b'), c('Co jest na tamtym, z tyłu?', 'd'), BYE),
          b: n('Kupuję śrut. Lubię go mieć w kieszeni, jak się przesypuje. Strzelałam raz, dawno, i zabrakło mi do nagrody. Teraz mam na nagrodę, tylko głupio zapytać. Kobieta w moim wieku.', BYE),
          d: n('Pomyłka. Zamówiono „Wracam”, a nikt nie odebrał. Nie zlukruję, bo może jednak.', BYE),
          po: n('[Pod ladą, na skrzynce po lukrze, siedzi miś z doszytym uchem.] Waży tyle, ile myślałam. Dokładnie tyle. Dla pana serce gratis, z napisem „Hydrolog”. Osiem liter, jeszcze zostało na wykrzyknik.', BYE),
        },
      },
    ],
  },
];

export const villageById = (id: string): VillagePlan | undefined => VILLAGES.find((v) => v.id === id);

/** Bombki w Jodłowie, współrzędne lokalne. */
export const BAUBLES: ReadonlyArray<P2> = [[-21.5, 24], [-42, 37], [39, 34], [79, 2], [-70, 17], [36, -67], [-26, -61], [14, 70]];

// ── działki ──

export const STREET_HALF = 3.2;

const segDist = (x: number, z: number, a: P2, b: P2): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};

const smooth = new Map<VillageId, P2[][]>();

/** Ulice z zaokrąglonymi zakrętami (lokalnie); z nich korzysta jezdnia, nawigacja i mapy. */
export function villageStreets(v: VillagePlan): P2[][] {
  const known = smooth.get(v.id);
  if (known) return known;
  const out = v.streets.map((street) => {
    let pts: P2[] = [...street];
    for (const cut of [7, 3, 1.4]) {
      const next: P2[] = [pts[0]];
      for (let i = 1; i < pts.length - 1; i++) {
        const b = pts[i];
        for (const o of [pts[i - 1], pts[i + 1]]) {
          const len = Math.hypot(o[0] - b[0], o[1] - b[1]), t = Math.min(0.4, cut / len);
          next.push([b[0] + (o[0] - b[0]) * t, b[1] + (o[1] - b[1]) * t]);
        }
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    return pts;
  });
  smooth.set(v.id, out);
  return out;
}

/** Te same ulice do rysowania: koniec, który po ścięciu zakrętu został obok drugiej ulicy, dociągnięty do jej osi. */
export function villageRibbons(v: VillagePlan): P2[][] {
  const all = villageStreets(v);
  const reach = (p: P2, own: number): P2 | null => {
    let best = 8, at: P2 | null = null;
    all.forEach((s, j) => {
      if (j === own) return;
      for (let i = 1; i < s.length; i++) {
        const a = s[i - 1], b = s[i], dx = b[0] - a[0], dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        const q: P2 = [a[0] + dx * t, a[1] + dz * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < best) [best, at] = [d, q];
      }
    });
    return best > 0.3 ? at : null;
  };
  return all.map((s, i) => {
    const head = reach(s[0], i), tail = reach(s[s.length - 1], i);
    return [...(head ? [head] : []), ...s, ...(tail ? [tail] : [])];
  });
}

/** Odległość lokalnego punktu od osi najbliższej ulicy wsi. */
export function villageStreetDist(v: VillagePlan, lx: number, lz: number): number {
  let best = Infinity;
  for (const s of villageStreets(v)) for (let i = 1; i < s.length; i++) best = Math.min(best, segDist(lx, lz, s[i - 1], s[i]));
  return best;
}

export interface VillageLot {
  /** środek domu (lokalnie) i punkt na osi ulicy naprzeciw */
  x: number; z: number; sx: number; sz: number;
  /** kierunek od ulicy do domu */
  nx: number; nz: number;
  /** numer działki: decyduje o domu, płocie i obejściu */
  k: number;
}

const lots = new Map<VillageId, VillageLot[]>();

/** Domy wzdłuż ulic: co ok. 24 m po obu stronach, z pominięciem skrzyżowań i placów. */
export function villageLots(v: VillagePlan): VillageLot[] {
  const known = lots.get(v.id);
  if (known) return known;
  const out: VillageLot[] = [];
  const SET = 17;
  villageStreets(v).forEach((s, si) => {
    for (const side of [1, -1]) {
      let next = 14;
      let run = 0;
      for (let i = 1; i < s.length; i++) {
        const [ax, az] = s[i - 1], [bx, bz] = s[i];
        const len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
        for (; next < run + len; next += 3) {
          const t = next - run, sx = ax + tx * t, sz = az + tz * t;
          const nx = -tz * side, nz = tx * side;
          const x = sx + nx * SET, z = sz + nz * SET;
          if (Math.hypot(x, z) > 113) continue;
          // odległość do własnej ulicy ma być taka jak odsunięcie, do innych nie mniejsza
          if (villageStreetDist(v, x, z) < SET - 2.5) continue;
          if (v.zones.some((q) => Math.hypot(x - q[0], z - q[1]) < q[2] + 8)) continue;
          if (Math.hypot(x - v.chapel[0], z - v.chapel[1]) < 18 || Math.hypot(x - v.well[0], z - v.well[1]) < 10) continue;
          if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 22)) continue;
          out.push({ x, z, sx, sz, nx, nz, k: out.length * 7 + si * 3 + (side > 0 ? 1 : 0) });
          next += 19;
        }
        run += len;
      }
    }
  });
  lots.set(v.id, out);
  return out;
}

/** Punkt lokalny nie zahacza o ulicę, plac, kaplicę ani cudzy dom. */
export function villageFree(v: VillagePlan, lx: number, lz: number, r: number, own?: VillageLot): boolean {
  if (villageStreetDist(v, lx, lz) < STREET_HALF + r) return false;
  if (v.zones.some((q) => Math.hypot(lx - q[0], lz - q[1]) < q[2] + r)) return false;
  if (Math.hypot(lx - v.chapel[0], lz - v.chapel[1]) < 8 + r || Math.hypot(lx - v.well[0], lz - v.well[1]) < 2.4 + r) return false;
  return !villageLots(v).some((o) => o !== own && Math.hypot(o.x - lx, o.z - lz) < 8 + r);
}
