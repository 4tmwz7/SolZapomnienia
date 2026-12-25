/**
 * wildlands.ts — dane północy i zachodu województwa: miejsca, drogi, rzeka, lasy, jeziora.
 * Z tego rysuje się teren (WildlandsBuilder) i z tego można rysować mapę.
 */

import type { PoiDef } from '../types/game';
import type { ContemplationSpotDef } from './monologues';

export type WildPlaceKind =
  | 'zdroj' | 'zalew' | 'kamieniolom' | 'klasztor' | 'wiatraki' | 'warzelnie'
  | 'lesniczowka' | 'wieza' | 'tartak' | 'zamek' | 'osrodek' | 'maszt' | 'poligon' | 'pgr' | 'radioteleskop' | 'skansen' | 'kurhany';

export interface WildPlace {
  id: string;
  name: string;
  x: number;
  z: number;
  /** promień polany / wyrównanego terenu wokół miejsca */
  r: number;
  kind: WildPlaceKind;
}

export type WildRoadKind = 'szosa' | 'polna' | 'kolejka';
export interface WildRoad { id: string; kind: WildRoadKind; pts: Array<[number, number]> }
export interface WildRiver { name: string; width: number; pts: Array<[number, number]> }
export interface WildForest { name: string; poly: Array<[number, number]> }
export interface WildLake { id: string; name: string; x: number; z: number; r: number; poly: Array<[number, number]> }

export const WILD_PLACES: WildPlace[] = [
  { id: 'teznie', name: 'Tężnie Solnogrodzkie (uzdrowisko)', x: -7200, z: -3650, r: 230, kind: 'zdroj' },
  { id: 'zalew', name: 'Zalew Kamionecki, zapora i młyn', x: -4640, z: -2520, r: 60, kind: 'zalew' },
  { id: 'kamieniolom', name: 'Kamieniołom gipsu „Turkus”', x: -4600, z: -5750, r: 250, kind: 'kamieniolom' },
  { id: 'klasztor', name: 'Klasztor Kamedułów na Solnej Górce', x: -8350, z: -5650, r: 90, kind: 'klasztor' },
  { id: 'wiatraki', name: 'Wiatraki pod Kamionką', x: -6100, z: -420, r: 120, kind: 'wiatraki' },
  { id: 'warzelnie', name: 'Stare warzelnie soli', x: -10150, z: -3200, r: 200, kind: 'warzelnie' },
  { id: 'lesniczowka', name: 'Leśniczówka „Puszcza Solna”', x: -3000, z: -10660, r: 70, kind: 'lesniczowka' },
  { id: 'wieza', name: 'Wieża widokowa w Puszczy Solnej', x: -1200, z: -11560, r: 50, kind: 'wieza' },
  { id: 'tartak', name: 'Tartak i stacja kolejki leśnej', x: -4850, z: -9700, r: 110, kind: 'tartak' },
  { id: 'zamek', name: 'Ruiny zamku nad Jeziorem Północnym', x: 4550, z: -12000, r: 80, kind: 'zamek' },
  { id: 'osrodek', name: 'Ośrodek wczasowy „Hutnik”', x: 5660, z: -11450, r: 120, kind: 'osrodek' },
  { id: 'maszt', name: 'RTCN Solnogród (maszt 300 m)', x: 7000, z: -12200, r: 120, kind: 'maszt' },
  { id: 'poligon', name: 'Poligon „Wrzosy”', x: 10500, z: -8450, r: 220, kind: 'poligon' },
  { id: 'pgr', name: 'PGR „Przodownik”', x: 3200, z: -14000, r: 170, kind: 'pgr' },
  { id: 'radioteleskop', name: 'Radioteleskop RT-32', x: -7800, z: -11750, r: 130, kind: 'radioteleskop' },
  { id: 'skansen', name: 'Skansen Wsi Solnej', x: 7000, z: -13700, r: 150, kind: 'skansen' },
  { id: 'kurhany', name: 'Kurhany z solnymi kryształami', x: -5200, z: -12950, r: 140, kind: 'kurhany' },
];

export const WILD_ROADS: WildRoad[] = [
  // ── zachód ──
  { id: 'zdrojowa', kind: 'szosa', pts: [[1700, -6800], [800, -6850], [-800, -6500], [-2300, -5700], [-3300, -5050], [-4600, -4350], [-5900, -3900], [-6900, -3540], [-7200, -3530], [-8000, -3480]] },
  { id: 'nadmorska_zach', kind: 'szosa', pts: [[-8000, -3480], [-8800, -3420], [-9600, -3330], [-10040, -3200]] },
  { id: 'brzegowa', kind: 'polna', pts: [[-10040, -3200], [-9950, -2500], [-9900, -1400], [-9850, -300], [-9950, 900], [-9800, 1700], [-9800, 2434]] },
  { id: 'wiatrakowa', kind: 'szosa', pts: [[-6900, -3540], [-6820, -2900], [-6760, -2200], [-6450, -1200], [-6200, -450], [-6000, 800], [-6200, 2420]] },
  { id: 'kamionka_zach', kind: 'polna', pts: [[-6760, -2200], [-6100, -2030], [-5330, -2000]] },
  { id: 'zaporowa', kind: 'szosa', pts: [[-5070, -2000], [-4640, -2180], [-4640, -2850], [-4600, -4350]] },
  { id: 'klasztorna', kind: 'polna', pts: [[-8000, -3480], [-8150, -4400], [-8050, -5200], [-8100, -5650], [-8270, -5660]] },
  { id: 'solny_dol', kind: 'polna', pts: [[-8100, -5650], [-8600, -6350], [-9250, -6950], [-9770, -7200]] },
  { id: 'kamieniolom', kind: 'polna', pts: [[-3300, -5050], [-3900, -5450], [-4280, -5750]] },
  { id: 'do_puszczy', kind: 'szosa', pts: [[-3900, -5450], [-4000, -6300], [-4060, -6800], [-4400, -7800], [-4850, -8900], [-4825, -9480], [-4817, -9550], [-4796, -9598]] },
  // ── północ ──
  { id: 'lesna', kind: 'szosa', pts: [[-4796, -9598], [-4764, -9648], [-4720, -9692], [-4100, -10200], [-3000, -10600], [-2100, -11100], [-1200, -11490], [100, -12000], [900, -12080], [1800, -12060], [2300, -11500], [2470, -10500]] },
  // kończy się na (8300, -11300): dojazd do masywu północno-wschodniego
  { id: 'jeziorna', kind: 'szosa', pts: [[2730, -10500], [3600, -10720], [4500, -10860], [5500, -10900], [5850, -11100], [6600, -10900], [7500, -10800], [8300, -11300]] },
  { id: 'zamkowa', kind: 'polna', pts: [[5850, -11100], [5950, -11800], [5700, -12250], [5000, -12300], [4640, -12110]] },
  { id: 'masztowa', kind: 'szosa', pts: [[7500, -10800], [7150, -11500], [6990, -12110]] },
  { id: 'skansenowa', kind: 'polna', pts: [[6990, -12110], [7500, -12500], [7450, -13200], [7000, -13580]] },
  { id: 'pegeerowska', kind: 'polna', pts: [[7000, -13580], [5600, -13720], [4300, -13900], [3230, -13890]] },
  { id: 'pegeerowska_lesna', kind: 'polna', pts: [[3230, -13890], [2350, -13000], [2150, -12100], [2300, -11500]] },
  // od Zarzecza: drugi dojazd do masywu i droga na poligon
  { id: 'zarzecka', kind: 'szosa', pts: [[12670, -9000], [12580, -9350], [12598, -9672]] },
  { id: 'poligonowa', kind: 'polna', pts: [[12670, -9000], [11700, -8600], [10800, -8420], [10000, -8100], [9500, -7300]] },
  { id: 'lipowiecka', kind: 'szosa', pts: [[2470, -10500], [2450, -9900], [2450, -9000], [2500, -7300]] },
  { id: 'radiowa', kind: 'polna', pts: [[-4796, -9598], [-4850, -9626], [-5800, -10200], [-6900, -11100], [-7720, -11700]] },
  { id: 'kurhanowa', kind: 'polna', pts: [[-7720, -11700], [-6600, -12500], [-5200, -12900], [-3800, -12500], [-2400, -12100], [-1200, -11490]] },
  { id: 'soldolska', kind: 'polna', pts: [[-10030, -7200], [-9980, -7500], [-9500, -8300], [-8300, -9300], [-8000, -10400], [-7720, -11700]] },
  // ── wsie południowe i wschodnie ──
  { id: 'borki', kind: 'polna', pts: [[-8370, 5200], [-8100, 4200], [-8200, 2465]] },
  { id: 'brzozowka', kind: 'polna', pts: [[-6200, 2420], [-6330, 3700], [-6130, 5500]] },
  { id: 'borki_brzozowka', kind: 'polna', pts: [[-8370, 5200], [-7200, 5650], [-6130, 5500]] },
  { id: 'brzozowka_pola', kind: 'polna', pts: [[-5870, 5500], [-5100, 5650], [-4500, 5700]] },
  { id: 'jodlow', kind: 'polna', pts: [[7120, 13000], [7250, 13700], [7670, 14100], [7638, 14247]] },
  { id: 'podgorze', kind: 'szosa', pts: [[13070, -600], [12300, -520], [11300, -500]] },
  // ── kolejka wąskotorowa do tartaku ──
  { id: 'kolejka', kind: 'kolejka', pts: [[-4850, -9750], [-4200, -10350], [-3300, -10900], [-2400, -11400], [-1500, -11900], [-500, -12550], [300, -12700]] },
];

/** Rzeka Solanka: od podnóża Góry Solnej, przez zalew, koło tężni do morza. */
export const WILD_RIVERS: WildRiver[] = [
  { name: 'Solanka', width: 24, pts: [[-2650, -2750], [-3200, -2860], [-3700, -2700], [-4100, -2560], [-4640, -2520], [-5200, -2480], [-5900, -2580], [-6600, -2780], [-7200, -3020], [-7900, -3120], [-8700, -2960], [-9500, -3000], [-10200, -2900], [-10760, -2860]] },
];

/** Zapora: punkt na rzece, przez który idzie droga `zaporowa`. */
export const WILD_DAM = { x: -4640, z: -2520 } as const;

/** Nieregularny brzeg: promień faluje w obrębie 0,8…1,0 r, deterministycznie z nazwy. */
function shore(x: number, z: number, rx: number, rz: number, seed: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const k = 0.9 + 0.055 * Math.sin(a * 2 + seed) + 0.03 * Math.sin(a * 5 + seed * 2.7) + 0.015 * Math.sin(a * 11 + seed * 1.3);
    out.push([Math.round(x + Math.cos(a) * rx * k), Math.round(z + Math.sin(a) * rz * k)]);
  }
  return out;
}

const lake = (id: string, name: string, x: number, z: number, r: number, seed: number): WildLake =>
  ({ id, name, x, z, r, poly: shore(x, z, r, r, seed) });

/** Jeziora województwa (te same środki i promienie co dawne koła) oraz zalew i wyrobisko. */
export const WILD_LAKES: WildLake[] = [
  lake('solne', 'Jezioro Solne', -7000, 3000, 420, 1.2),
  lake('czarne', 'Jezioro Czarne', -7800, 11200, 350, 2.9),
  lake('polnocne', 'Jezioro Północne', 5000, -11500, 500, 4.1),
  lake('zurawie', 'Jezioro Żurawie', 13800, 1500, 300, 0.6),
  lake('ton', 'Wielka Toń', -9200, -10200, 600, 5.3),
  lake('trzcinowe', 'Jezioro Trzcinowe', -9500, 8000, 250, 3.4),
  lake('glinianka', 'Glinianka', 13200, -3000, 260, 2.1),
  lake('lesne', 'Jezioro Leśne', -9300, 500, 350, 5.9),
  { id: 'zalew', name: 'Zalew Kamionecki', x: -4260, z: -2550, r: 380, poly: [[-4640, -2620], [-4480, -2700], [-4260, -2760], [-4050, -2690], [-3900, -2720], [-3860, -2610], [-3990, -2530], [-3930, -2420], [-4100, -2370], [-4300, -2420], [-4470, -2370], [-4640, -2420]] },
  { id: 'turkus', name: 'Wyrobisko „Turkus”', x: -4640, z: -5790, r: 190, poly: shore(-4640, -5790, 190, 140, 1.7) },
];

export const WILD_FORESTS: WildForest[] = [
  { name: 'Puszcza Solna', poly: [[-6900, -9200], [-5400, -8500], [-3600, -8300], [-2100, -8900], [-900, -9600], [900, -10500], [1500, -11400], [1300, -12500], [500, -13500], [-1600, -13800], [-3600, -13500], [-4700, -12400], [-6300, -12100], [-7100, -10700]] },
  { name: 'Las Klasztorny', poly: [[-9300, -6300], [-8600, -6900], [-7600, -6400], [-7300, -5300], [-7800, -4500], [-8900, -4700], [-9500, -5400]] },
  { name: 'Las Zdrojowy', poly: [[-8300, -4300], [-6700, -4350], [-6100, -3900], [-6500, -3720], [-7600, -4050], [-8300, -3900]] },
  { name: 'Bór Zamkowy', poly: [[3000, -12300], [4000, -12900], [5600, -12900], [6600, -12200], [6400, -11500], [5950, -12000], [4900, -12500], [4200, -12450], [3700, -11700], [3100, -11500]] },
  { name: 'Las Nadrzeczny', poly: [[-6500, -2000], [-5900, -1500], [-5200, -1300], [-4300, -1500], [-3400, -2100], [-3000, -2600], [-3600, -2250], [-4600, -2000], [-5600, -1850]] },
  { name: 'Bory Zachodnie', poly: [[-5600, -7000], [-3300, -6100], [-2700, -6600], [-3300, -7700], [-4700, -7600]] },
];

/** Miejsca już istniejące, które muszą zostać suche i na swoim terenie: [x, z, promień]. */
export const WILD_KEEP: ReadonlyArray<readonly [number, number, number]> = [
  [-3800, -4600, 45], [-6900, -1200, 45], [-5600, 2800, 45], [-9200, -5200, 45], [-2400, -9600, 45], [1800, -12200, 45],
  [7200, -10400, 45], [12900, -6400, 45], [-10400, 10200, 45], [-7600, 12800, 45], [-6400, 8400, 45], [-9800, 4200, 45],
  [1802, -12196, 45], [7203, -10396, 45], [-5597, 2804, 45], [2600, -10494, 45], [-3792, -4588, 45], [5000, -10996, 40], [-7000, 3426, 40],
  [3200, -8900, 50], [-4200, -6800, 50],
];

/** Tablice z historią (zwykłe punkty „obejrzyj”). */
const poi = (id: string, x: number, z: number, title: string, inspectionText: string, category: PoiDef['category'] = 'sign'): PoiDef =>
  ({ id: `wild_poi_${id}`, title, region: 'solnogrod', x, z, accessibleAtWater: 3, category, inspectionText });

export const WILD_POIS: PoiDef[] = [
  poi('teznie', -7178, -3600, 'Tablica zdrojowa', 'Tężnie wzniesiono w 1909 roku. Solanka spływa po tarninie i paruje; kuracjuszom każe się oddychać głęboko. Dopisek długopisem: „Oddycham od dwóch tygodni. Żona nadal ta sama”.'),
  poi('zalew', -4668, -2440, 'Zapora Kamionecka', 'Spiętrzono w 1961 roku. Pod wodą zostało czternaście gospodarstw i krzyż przydrożny. Właściciele dostali mieszkania w blokach. Krzyż nie dostał nic.'),
  poi('kamieniolom', -4350, -5735, 'Kamieniołom „Turkus”', 'Gips wydobywano do 1979 roku, aż wyrobisko zalała woda, której nikt nie zamawiał. Zakaz kąpieli. Pod zakazem ktoś powiesił mokre kąpielówki.'),
  poi('klasztor', -8262, -5642, 'Furta klasztorna', 'Kameduli milczą od 1640 roku. Przerwali raz, w 1953, żeby powiedzieć urzędnikowi, gdzie ma wyjście. Urzędnik zaprotokołował.'),
  poi('wiatraki', -6110, -395, 'Trzy koźlaki', 'Z dwunastu wiatraków zostały trzy. Resztę rozebrano na opał zimą 1963. Te ocalały, bo stały najdalej od drogi.', 'ruin'),
  poi('warzelnie', -10080, -3150, 'Baseny warzelni', 'Różowy kolor to bakterie, biały to sól. Warzelnia stoi od 1971. Plan produkcji wykonuje się nadal, na papierze w stu czterech procentach.', 'ruin'),
  poi('lesniczowka', -2988, -10636, 'Ogłoszenie leśniczego', '„Nie dokarmiać dzików. Nie pytać o światła nad uroczyskiem. Drewno na opał tylko z asygnatą”. Drugie zdanie podkreślone dwa razy.'),
  poi('tartak', -4822, -9668, 'Stacja Tartak', 'Kolejka wąskotorowa woziła stąd deski i grzybiarzy. Ostatni kurs: 30 października 1986. W rozkładzie nadal widnieje codziennie o 6.40.'),
  poi('zamek', 4572, -11978, 'Ruina zamku solnego', 'Starosta trzymał tu skarbiec z solą. Szwedzi spalili zamek, ale soli nie znaleźli. Archeolodzy z 1975 też nie. Studnia jest wciąż zasypana.', 'ruin'),
  poi('osrodek', 5610, -11428, 'Regulamin ośrodka „Hutnik”', 'Turnus od soboty. Kajaki wydaje się za dowodem. Cisza nocna od 22.00, dansing do 23.00. Na marginesie: „Aniu, wróć w sierpniu. Domek 4”.', 'memory'),
  poi('maszt', 6978, -12172, 'RTCN Solnogród', 'Trzysta metrów stali i odciągi grubości ręki. Nadaje dwa programy telewizji i jeden sygnał, którego nie ma w ramówce.'),
  poi('poligon', 10462, -8428, 'Tablica poligonu', '„Teren wojskowy. Wstęp wzbroniony”. Jednostkę przeniesiono w 1984, czołg nie chciał odpalić. Grzybiarze mówią o nim „nasz”.'),
  poi('pgr', 3172, -13970, 'Tablica przodowników', 'Zdjęcia najlepszych traktorzystów, rok 1978. Trzy wyblakły, jednemu dorysowano wąsy. Plan skupu: wykonany. Kombajn: czeka na część.', 'memory'),
  poi('radioteleskop', -7776, -11712, 'RT-32', 'Zbudowany do słuchania kosmosu. Od 1983 odbiera głównie kurki kurzej fermy i jeden regularny sygnał co 47 sekund. Dyrekcja woli mówić o fermie.'),
  poi('skansen', 7022, -13662, 'Skansen Wsi Solnej', 'Kościół z 1702 roku przewieziono tu belka po belce. Trzy belki zostały. Nikt nie wie które, ale dach wie.'),
  poi('kurhany', -5180, -12922, 'Kurhany', 'Ludzie sprzed Piastów chowali zmarłych z bryłą soli w dłoni. Sól wyrosła przez ziemię. Miejscowi nie zbierają: „to czyjeś”.', 'shrine'),
];

/** Skrzynki z solą: jednorazowa nagroda, trwałość przez listę przeszukanych rekwizytów. */
export interface WildCache { id: string; label: string; x: number; z: number; rewardSalt: number; rewardAmmo?: number; noteText: string }
const cache = (id: string, x: number, z: number, label: string, rewardSalt: number, noteText: string): WildCache =>
  ({ id: `wild_cache_${id}`, x, z, label, rewardSalt, noteText });

export const WILD_CACHES: WildCache[] = [
  cache('teznie', -7268, -3690, 'Puszka po landrynkach', 12, 'Wciśnięta między gałązki tarniny. „Na czarną godzinę. Nie dla Zdziśka”.'),
  cache('mlyn', -4700, -2462, 'Skrzynka młynarza', 14, 'Pod workami: sól i rachunek na trzy kwintale mąki, niezapłacony od 1968.'),
  cache('kamieniolom', -4390, -5806, 'Skrzynka strzałowego', 18, 'Pusta po lontach, pełna po brzegi solą. Ktoś miał boczny interes.'),
  cache('warzelnie', -10176, -3268, 'Worek za pompownią', 16, 'Plomba państwowa, zerwana bardzo starannie.'),
  cache('wieza', -1212, -11548, 'Chlebak pod wieżą', 10, 'Termos, mapa z zakreślonym bagnem i garść kryształów.'),
  cache('zamek', 4532, -12022, 'Schowek w murze', 24, 'Skarbiec starosty to nie jest. Ale Szwedzi i tak by przegapili.'),
  cache('poligon', 10540, -8490, 'Skrzynka amunicyjna', 12, 'Zamiast amunicji sól i karta do gry. Dama pik.'),
  cache('kurhany', -5228, -12978, 'Gliniany garnek', 20, 'Odsłonięty przez dziki. Zostawiasz połowę, tak wypada.'),
];

/** Chwile zadumy: widoki warte zatrzymania. */
const think = (id: string, x: number, z: number, title: string, subtitle: string, placeReflection: string): ContemplationSpotDef =>
  ({ id: `wild_zaduma_${id}`, title, subtitle, region: 'solnogrod', x, z, accessibleAtWater: 3, placeReflection });

export const WILD_CONTEMPLATION: ContemplationSpotDef[] = [
  think('teznie', -7230, -3672, 'Ławka pod tężnią', 'Kapanie solanki i zapach tarniny', 'Kapie równo, jak w kuchni matki, kiedy kran nie domykał. Tu każą to nazywać leczeniem i płacić za turnus. Siedzę za darmo i oddycham na zapas.'),
  think('zalew', -4662, -2610, 'Korona zapory', 'Woda po jednej stronie, młyn po drugiej', 'Czternaście gospodarstw. Znam ten rachunek, tylko liczby bywają większe. Z góry wygląda to jak ładne jezioro i nikt nie musi nic więcej wiedzieć.'),
  think('klasztor', -8284, -5668, 'Mur klasztorny', 'Cała zachodnia strona województwa', 'Oni milczą z wyboru. U nas w miasteczku milczało się z przydziału. Z tej górki słychać różnicę.'),
  think('wieza', -1188, -11545, 'Pod wieżą w puszczy', 'Sosny, które pamiętają więcej niż kroniki', 'Las nie pyta o dowód. Skrzypi, sypie igłami i robi swoje od dwustu lat, przez wszystkie plany pięcioletnie.'),
  think('zamek', 4548, -11990, 'Dziedziniec ruin', 'Jezioro Północne z góry', 'Ktoś tu pilnował soli tak długo, że zostały po nim same ściany. Pilnujemy nadal, tylko ściany są teraz z pustaków.'),
  think('kurhany', -5200, -12928, 'Między kurhanami', 'Kryształy wyrastające z darni', 'Nie mają nazwisk, a sól i tak o nich pamięta. Moim umarłym dałem nazwiska i sam nie zawsze je wymawiam.'),
];

/** Strumienie: płytkie dolinki z wąską wodą, wierzbami i trzciną. */
export const WILD_STREAMS: WildRiver[] = [
  { name: 'Kamedułka', width: 9, pts: [[-8900, -4900], [-8620, -4300], [-8320, -3900], [-8450, -3300], [-8560, -2970]] },
  { name: 'Krowi Rów', width: 8, pts: [[-7750, -1300], [-7560, -2050], [-7950, -2600], [-7880, -3115]] },
  { name: 'Lipka', width: 8, pts: [[-4550, -900], [-5300, -1300], [-5620, -1900], [-5900, -2575]] },
  { name: 'Gipsówka', width: 8, pts: [[-3250, -4350], [-3900, -3650], [-3950, -3100], [-4100, -2750]] },
  { name: 'Leśny Potok', width: 8, pts: [[-9640, 520], [-10150, 660], [-10740, 690]] },
  { name: 'Czarna Struga', width: 11, pts: [[-1500, -13300], [-2200, -12600], [-3200, -11850], [-3900, -11050], [-5000, -10550], [-6400, -10300], [-7600, -10050], [-8680, -10200]] },
  { name: 'Borowianka', width: 8, pts: [[-500, -9500], [-1800, -10250], [-2500, -11150], [-3200, -11850]] },
  { name: 'Zamkowa Struga', width: 10, pts: [[1200, -13700], [2600, -13200], [3800, -12700], [4550, -11900]] },
  { name: 'Skansenówka', width: 9, pts: [[5380, -11700], [6800, -11950], [7400, -12800], [8150, -12900]] },
  { name: 'Wrzosówka', width: 8, pts: [[7600, -9800], [8100, -9100], [8650, -8300], [9000, -7800]] },
  { name: 'Solnica', width: 8, pts: [[-9300, -7900], [-8950, -9000], [-9180, -9650]] },
];

/** Zwykła odległość punktu od łamanej (na potrzeby rozrzutu oczek). */
function lineDist(x: number, z: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const dx = pts[i][0] - ax;
    const dz = pts[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

const rnd = (a: number, b: number, salt: number): number => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(salt + 7, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const VILLAGE_POINTS: Array<[number, number]> = [[-5200, -2000], [2600, -10500], [-9900, -7200], [12800, -9000]];

/** Oczka i stawy rozsiane po zachodzie i północy (bez pasa lotniska, dróg i zabudowy). */
export const WILD_PONDS: WildLake[] = (() => {
  const out: WildLake[] = [];
  const cell = 780;
  const boxes: Array<[number, number, number, number]> = [[-10100, -2900, -7600, 1900], [-10100, 14700, -14400, -7850]];
  for (const [x0, x1, z0, z1] of boxes) {
    for (let i = 0; x0 + i * cell < x1; i++) {
      for (let j = 0; z0 + j * cell < z1; j++) {
        if (rnd(i, j, z0) < 0.2) continue;
        const x = Math.round(x0 + i * cell + rnd(i, j, 1) * cell);
        const z = Math.round(z0 + j * cell + rnd(i, j, 2) * cell);
        const r = Math.round(30 + rnd(i, j, 3) ** 2 * 45);
        if (x > x1 || z > z1) continue;
        if (x > 8200 && z < -8850) continue; // masyw górski (MassifBuilder)
        if (x > 1600 && x < 7400 && z > -11000 && z < -7000) continue; // lotnisko i okolice (osobny krajobraz)
        if (WILD_ROADS.some((q) => lineDist(x, z, q.pts) < r + 90)) continue;
        if ([...WILD_RIVERS, ...WILD_STREAMS].some((q) => lineDist(x, z, q.pts) < r + 80)) continue;
        if (WILD_PLACES.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + r + 90)) continue;
        if (WILD_LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.r + r + 120)) continue;
        if (WILD_KEEP.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + r + 100)) continue;
        if (VILLAGE_POINTS.some(([vx, vz]) => Math.hypot(x - vx, z - vz) < r + 320)) continue;
        out.push({ id: `staw_${out.length + 1}`, name: 'Staw', x, z, r, poly: shore(x, z, r, r * (0.6 + rnd(i, j, 4) * 0.4), rnd(i, j, 5) * 6) });
      }
    }
  }
  return out;
})();
