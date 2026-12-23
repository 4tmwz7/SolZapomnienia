/**
 * massif.ts — masyw Śpiącego Górnika w północno-wschodnim rogu mapy (bez THREE).
 * Z tego rysuje się teren (massifTerrain), modele (MassifBuilder) i mapę.
 * Współrzędne świata: +x na wschód, +z na południe, wysokości w metrach.
 */

import type { PoiDef } from '../types/game';
import type { ContemplationSpotDef } from './monologues';

export interface MassifPeak { id: string; name: string; x: number; z: number; h: number }
export interface MassifLake { id: string; name: string; x: number; z: number; y: number; poly: Array<[number, number]> }
export interface MassifRoad { id: string; name: string; pts: Array<[number, number]> }
export interface MassifTrail { id: string; name: string; color: 'czerwony' | 'niebieski' | 'zielony' | 'zolty'; time: string; pts: Array<[number, number]> }
export interface MassifPlace { id: string; name: string; x: number; z: number; kind: string }

/** Prostokąt, który masyw przejmuje od reszty świata (tam rysuje i liczy się tylko mój teren). */
export const MASSIF_RECT = { x0: 8400, x1: 15000, z0: -15000, z1: -9200 } as const;

/** Obrys masywu dla mapy. */
export const MASSIF_AREA: Array<[number, number]> = [
  [8400, -10300], [10600, -10300], [11000, -9300], [13200, -9250], [15000, -9500], [15000, -15000], [8400, -15000],
];

export const MASSIF_PEAKS: MassifPeak[] = [
  { id: 'gornik', name: 'Śpiący Górnik', x: 11800, z: -12500, h: 2000 },
  { id: 'nadszybek', name: 'Siwy Nadszybek', x: 11100, z: -11950, h: 1620 },
  { id: 'karbidowka', name: 'Karbidówka', x: 12600, z: -11900, h: 1540 },
  { id: 'kopieniec', name: 'Kopieniec Słony', x: 10750, z: -11250, h: 1460 },
  { id: 'kaganek', name: 'Turnia Kaganka', x: 12850, z: -11150, h: 1340 },
  { id: 'hawiarska', name: 'Hawiarska Kopa', x: 12900, z: -13850, h: 1260 },
  { id: 'warzelna', name: 'Warzelna Czuba', x: 13800, z: -10750, h: 1190 },
  { id: 'sztygar', name: 'Kopa Sztygara', x: 9550, z: -12150, h: 1080 },
];

/** Nieregularny brzeg (deterministyczny). */
function shore(x: number, z: number, rx: number, rz: number, seed: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const k = 0.93 + 0.07 * Math.sin(a * 2 + seed) + 0.045 * Math.sin(a * 5 + seed * 2.7) + 0.02 * Math.sin(a * 11 + seed);
    out.push([Math.round(x + Math.cos(a) * rx * k), Math.round(z + Math.sin(a) * rz * k)]);
  }
  return out;
}

export const MASSIF_LAKES: MassifLake[] = [
  { id: 'zielone', name: 'Zielone Oko', x: 11820, z: -11360, y: 1050, poly: shore(11820, -11360, 165, 210, 1.3) },
  { id: 'czarne', name: 'Czarny Kaganiec', x: 11850, z: -11975, y: 1400, poly: shore(11850, -11975, 118, 92, 4.2) },
];

export const MASSIF_ROADS: MassifRoad[] = [
  {
    id: 'do_jeziora', name: 'Droga do Zielonego Oka',
    pts: [[12598, -9672], [12599, -9688], [12592, -9712], [12564, -9762], [12564, -9786], [12573, -9809], [12588, -9828], [12690, -9929], [12733, -9987], [12750, -10003], [12827, -10062], [12836, -10084], [12833, -10108], [12814, -10123], [12791, -10132], [12768, -10138], [12747, -10150], [12725, -10159], [12704, -10171], [12685, -10186], [12663, -10195], [12640, -10201], [12578, -10237], [12467, -10283], [12444, -10289], [12420, -10286], [12399, -10274], [12377, -10265], [12358, -10250], [12329, -10212], [12246, -10164], [12222, -10158], [12200, -10149], [12177, -10143], [12158, -10128], [12137, -10116], [12118, -10101], [12097, -10089], [12075, -10080], [12029, -10093], [11984, -10111], [11964, -10123], [11941, -10129], [11917, -10132], [11850, -10160], [11804, -10172], [11737, -10200], [11691, -10212], [11647, -10231], [11605, -10255], [11588, -10272], [11573, -10291], [11523, -10342], [11511, -10362], [11496, -10381], [11479, -10398], [11467, -10419], [11391, -10478], [11340, -10529], [11302, -10558], [11278, -10555], [11261, -10538], [11249, -10517], [11234, -10498], [11214, -10486], [11190, -10492], [11173, -10509], [11164, -10531], [11164, -10579], [11192, -10646], [11204, -10666], [11226, -10676], [11248, -10666], [11267, -10652], [11284, -10635], [11305, -10623], [11327, -10614], [11374, -10601], [11415, -10577], [11430, -10558], [11449, -10544], [11470, -10532], [11484, -10513], [11505, -10501], [11529, -10501], [11553, -10504], [11576, -10510], [11600, -10513], [11648, -10513], [11671, -10519], [11688, -10536], [11709, -10548], [11728, -10563], [11776, -10563], [11823, -10569], [11871, -10569], [11894, -10575], [11915, -10587], [12011, -10587], [12028, -10604], [12064, -10667], [12086, -10676], [12110, -10682], [12132, -10691], [12151, -10706], [12195, -10763], [12229, -10797], [12238, -10819], [12238, -10891], [12247, -10913], [12291, -10970], [12308, -10987], [12327, -11002], [12341, -11021], [12375, -11055], [12387, -11076], [12400, -11122], [12400, -11218], [12397, -11242], [12397, -11362], [12390, -11385], [12376, -11404], [12364, -11425], [12349, -11444], [12325, -11447], [12305, -11435], [12247, -11391], [12231, -11374], [12216, -11355], [12207, -11333], [12200, -11310], [12207, -11262], [12213, -11239], [12216, -11215], [12229, -11169], [12219, -11147], [12202, -11130], [12182, -11118], [12163, -11103], [12129, -11069], [12091, -11040], [12070, -11028], [12047, -11022], [12023, -11022], [11999, -11025], [11950, -11040]],
  },
  {
    id: 'na_przelecz', name: 'Droga na Przełęcz Sztolni',
    pts: [[12685, -10186], [12707, -10195], [12728, -10207], [12747, -10222], [12756, -10244], [12753, -10268], [12734, -10282], [12712, -10292], [12665, -10304], [12645, -10316], [12623, -10325], [12602, -10337], [12583, -10352], [12494, -10389], [12473, -10401], [12449, -10397], [12429, -10385], [12410, -10371], [12389, -10359], [12344, -10340], [12325, -10326], [12291, -10292], [12272, -10277], [12231, -10253], [12209, -10244], [12162, -10232], [12143, -10217], [12129, -10198], [12112, -10181], [12091, -10169], [12067, -10172], [12001, -10200], [11977, -10206], [11930, -10212], [11863, -10240], [11815, -10240], [11795, -10252], [11771, -10258], [11748, -10261], [11724, -10267], [11658, -10295], [11646, -10316], [11649, -10339], [11668, -10354], [11690, -10363], [11714, -10363], [11738, -10366], [11761, -10373], [11785, -10373], [11880, -10385], [11904, -10391], [11928, -10391], [11974, -10404], [11996, -10413], [12042, -10425], [12063, -10437], [12078, -10456], [12090, -10477], [12102, -10524], [12140, -10553], [12157, -10570], [12176, -10584], [12188, -10605], [12205, -10622], [12243, -10651], [12264, -10663], [12276, -10684], [12310, -10718], [12322, -10739], [12339, -10756], [12358, -10770], [12380, -10780], [12399, -10794], [12420, -10806], [12439, -10821], [12460, -10833], [12504, -10851], [12528, -10851], [12547, -10837], [12568, -10825], [12616, -10818], [12640, -10818], [12662, -10809], [12681, -10794], [12696, -10775], [12716, -10763], [12740, -10760], [12761, -10772], [12780, -10787], [12804, -10787], [12821, -10770], [12840, -10755], [12855, -10736], [12874, -10722], [12908, -10688], [12928, -10676], [12975, -10663], [12995, -10675], [13014, -10720], [13014, -10768], [13020, -10791], [13032, -10812], [13053, -10824], [13077, -10827], [13100, -10821], [13124, -10817], [13196, -10817], [13219, -10821], [13243, -10827], [13265, -10836], [13288, -10842], [13309, -10830], [13332, -10836], [13356, -10840], [13370, -10859], [13367, -10882], [13353, -10901], [13353, -10925], [13320, -10940]],
  },
  {
    id: 'na_warzelna', name: 'Droga na Warzelną Czubę',
    pts: [[13320, -10940], [13329, -10913], [13377, -10913], [13411, -10880], [13430, -10865], [13452, -10856], [13476, -10856], [13500, -10853], [13522, -10843], [13556, -10809], [13568, -10789], [13590, -10779], [13614, -10783], [13634, -10795], [13657, -10804], [13681, -10804], [13704, -10810], [13748, -10828], [13771, -10835], [13795, -10835], [13818, -10825], [13837, -10811], [13851, -10792], [13857, -10769], [13839, -10724], [13822, -10707], [13798, -10707], [13777, -10719], [13800, -10750]],
  },
  {
    id: 'na_sztygara', name: 'Droga na Kopę Sztygara',
    pts: [[8300, -11300], [8370, -11370], [8440, -11440], [8457, -11423], [8472, -11404], [8484, -11383], [8498, -11364], [8536, -11335], [8558, -11326], [8582, -11323], [8606, -11323], [8627, -11335], [8644, -11352], [8665, -11364], [8689, -11364], [8711, -11354], [8753, -11330], [8772, -11316], [8786, -11297], [8795, -11275], [8810, -11256], [8832, -11246], [8856, -11249], [8879, -11256], [8901, -11265], [8924, -11271], [8947, -11280], [8967, -11292], [8990, -11301], [9010, -11313], [9048, -11343], [9065, -11360], [9077, -11380], [9101, -11387], [9123, -11377], [9140, -11361], [9154, -11341], [9164, -11319], [9182, -11250], [9188, -11202], [9198, -11180], [9204, -11157], [9223, -11142], [9245, -11133], [9268, -11127], [9292, -11124], [9313, -11112], [9332, -11097], [9346, -11078], [9385, -11049], [9435, -10998], [9465, -10960], [9482, -10943], [9577, -10870], [9611, -10836], [9630, -10821], [9652, -10812], [9676, -10815], [9690, -10834], [9687, -10858], [9675, -10879], [9666, -10901], [9641, -10994], [9629, -11014], [9629, -11182], [9629, -11206], [9641, -11227], [9654, -11274], [9672, -11318], [9684, -11339], [9699, -11358], [9702, -11382], [9702, -11406], [9711, -11428], [9714, -11452], [9738, -11493], [9751, -11539], [9780, -11578], [9792, -11624], [9789, -11648], [9770, -11662], [9748, -11672], [9726, -11662], [9711, -11643], [9708, -11620], [9702, -11596], [9699, -11573], [9689, -11550], [9660, -11512], [9616, -11494], [9544, -11494], [9521, -11500], [9498, -11509], [9486, -11530], [9477, -11552], [9471, -11575], [9459, -11596], [9444, -11615], [9432, -11636], [9429, -11660], [9420, -11682], [9417, -11706], [9405, -11727], [9405, -11799], [9408, -11822], [9402, -11846], [9393, -11868], [9371, -11877], [9347, -11874], [9332, -11855], [9298, -11821], [9279, -11806], [9257, -11797], [9233, -11797], [9209, -11800], [9186, -11806], [9162, -11806], [9141, -11818], [9132, -11841], [9132, -11889], [9129, -11912], [9132, -11936], [9141, -11958], [9153, -11979], [9174, -11991], [9198, -11994], [9222, -11994], [9243, -12006], [9260, -12023], [9280, -12035], [9303, -12044], [9312, -12067], [9309, -12090], [9292, -12107], [9268, -12107], [9244, -12110], [9221, -12117], [9209, -12137], [9199, -12160], [9199, -12184], [9216, -12201], [9240, -12204], [9264, -12204], [9311, -12216], [9330, -12231], [9344, -12250], [9350, -12273], [9362, -12294], [9362, -12318], [9379, -12335], [9383, -12359], [9389, -12382], [9407, -12426], [9419, -12447], [9428, -12469], [9451, -12478], [9474, -12472], [9491, -12455], [9500, -12433], [9491, -12411], [9474, -12394], [9459, -12375], [9440, -12360], [9434, -12337], [9434, -12289], [9437, -12265], [9443, -12242], [9443, -12218], [9425, -12174], [9431, -12150], [9446, -12131], [9484, -12102], [9504, -12090], [9527, -12081], [9550, -12084], [9573, -12093], [9593, -12105], [9608, -12124], [9617, -12146], [9611, -12170], [9592, -12184], [9575, -12201], [9551, -12201], [9532, -12187], [9526, -12163], [9550, -12150]],
  },
];

export const MASSIF_TRAILS: MassifTrail[] = [
  {
    id: 'na_gornika', name: 'Na Śpiącego Górnika (łańcuchy)', color: 'czerwony', time: '3 h 20 min',
    pts: [[11950, -11040], [11928, -11052], [11900, -11066], [11880, -11100], [11872, -11094], [11816, -11094], [11760, -11122], [11730, -11135], [11718, -11136], [11690, -11136], [11662, -11150], [11620, -11192], [11600, -11200], [11620, -11234], [11620, -11318], [11615, -11330], [11620, -11346], [11620, -11500], [11634, -11528], [11650, -11550], [11620, -11570], [11592, -11584], [11564, -11584], [11536, -11570], [11508, -11584], [11508, -11598], [11550, -11640], [11578, -11654], [11732, -11654], [11746, -11654], [11830, -11696], [11844, -11710], [11844, -11724], [11816, -11738], [11732, -11822], [11676, -11850], [11662, -11864], [11648, -11892], [11648, -11990], [11662, -12018], [11680, -12040], [11662, -12074], [11606, -12102], [11592, -12102], [11536, -12074], [11522, -12060], [11466, -12032], [11438, -12046], [11410, -12102], [11410, -12130], [11396, -12158], [11396, -12200], [11354, -12284], [11354, -12298], [11326, -12354], [11326, -12368], [11330, -12380], [11340, -12382], [11368, -12368], [11424, -12312], [11452, -12312], [11508, -12340], [11536, -12340], [11564, -12354], [11578, -12368], [11592, -12396], [11592, -12424], [11620, -12480], [11634, -12494], [11648, -12494], [11760, -12382], [11788, -12368], [11802, -12368], [11816, -12396], [11788, -12410], [11774, -12424], [11760, -12452], [11760, -12480], [11774, -12508], [11800, -12500]],
  },
  {
    id: 'wokol', name: 'Wokół Zielonego Oka', color: 'niebieski', time: '45 min',
    pts: [[11600, -11200], [11720, -11138], [11880, -11130], [12000, -11210], [12025, -11340], [11990, -11470], [11900, -11575], [11760, -11585], [11650, -11550]],
  },
  {
    id: 'kopieniec', name: 'Od schroniska na Kopieniec', color: 'zielony', time: '1 h 30 min',
    pts: [[11600, -11200], [11620, -11234], [11620, -11388], [11620, -11458], [11592, -11514], [11578, -11528], [11550, -11542], [11508, -11542], [11480, -11556], [11466, -11528], [11452, -11514], [11438, -11514], [11410, -11542], [11396, -11570], [11396, -11598], [11340, -11710], [11340, -11752], [11326, -11780], [11298, -11794], [11256, -11710], [11242, -11696], [11214, -11682], [11158, -11710], [11130, -11738], [11102, -11752], [11018, -11710], [11004, -11696], [11004, -11668], [10990, -11640], [10962, -11612], [10850, -11556], [10836, -11542], [10808, -11486], [10794, -11472], [10780, -11444], [10794, -11416], [10822, -11388], [10836, -11360], [10822, -11332], [10808, -11318], [10780, -11304], [10752, -11276], [10752, -11262], [10750, -11250]],
  },
  {
    id: 'karbidowka', name: 'Z przełęczy na Karbidówkę', color: 'zolty', time: '1 h 10 min',
    pts: [[13320, -10940], [13328, -10926], [13342, -10912], [13370, -10856], [13342, -10842], [13314, -10870], [13286, -10884], [13272, -10884], [13216, -10856], [13160, -10884], [13048, -10884], [13020, -10870], [13006, -10842], [12992, -10828], [12936, -10800], [12922, -10800], [12894, -10814], [12880, -10828], [12810, -10968], [12796, -10968], [12740, -10940], [12726, -10940], [12712, -10954], [12712, -10968], [12740, -11024], [12684, -11080], [12670, -11108], [12684, -11136], [12698, -11136], [12712, -11150], [12754, -11234], [12754, -11262], [12712, -11346], [12712, -11430], [12698, -11458], [12642, -11486], [12628, -11500], [12600, -11556], [12600, -11626], [12572, -11682], [12516, -11738], [12502, -11738], [12446, -11710], [12418, -11710], [12390, -11724], [12376, -11724], [12348, -11738], [12320, -11724], [12306, -11738], [12292, -11766], [12292, -11780], [12306, -11794], [12334, -11808], [12362, -11794], [12376, -11794], [12390, -11808], [12418, -11864], [12432, -11878], [12544, -11822], [12572, -11794], [12586, -11794], [12600, -11822], [12642, -11864], [12642, -11878], [12614, -11934], [12600, -11948], [12586, -11934], [12600, -11900]],
  },
];

export const MASSIF_PLACES: MassifPlace[] = [
  { id: 'schronisko', name: 'Schronisko nad Zielonym Okiem', x: 11622, z: -11190, kind: 'schronisko' },
  { id: 'parking', name: 'Parking pod Zielonym Okiem', x: 11950, z: -11040, kind: 'parking' },
  { id: 'kolej_dol', name: 'Dolna stacja kolejki', x: 10420, z: -10420, kind: 'kolejka' },
  { id: 'kolej_gora', name: 'Górna stacja (Kopieniec)', x: 10750, z: -11250, kind: 'kolejka' },
  { id: 'krzyz', name: 'Krzyż na Śpiącym Górniku', x: 11800, z: -12500, kind: 'krzyz' },
  { id: 'krzyz_prog', name: 'Krzyż na progu', x: 11780, z: -11870, kind: 'krzyz' },
  { id: 'przelecz', name: 'Przełęcz Sztolni', x: 13320, z: -10940, kind: 'przelecz' },
  { id: 'bacowka', name: 'Bacówka Hanysów', x: 12460, z: -9760, kind: 'bacowka' },
  { id: 'goprowka', name: 'Dyżurka GOPR', x: 11990, z: -11000, kind: 'gopr' },
  { id: 'grota', name: 'Grota Kryształowa', x: 12130, z: -11650, kind: 'grota' },
  { id: 'szybowiec', name: 'Wrak szybowca „Mucha”', x: 12850, z: -13500, kind: 'wrak' },
  { id: 'sztolnia', name: 'Stara sztolnia', x: 13420, z: -11000, kind: 'sztolnia' },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Treść: tablice, skrzynki, zaduma, zagadka „imiona na krzyżu”
// ─────────────────────────────────────────────────────────────────────────────

const poi = (id: string, x: number, z: number, title: string, inspectionText: string, category: PoiDef['category'] = 'sign'): PoiDef =>
  ({ id: `massif_poi_${id}`, title, region: 'solnogrod', x, z, accessibleAtWater: 3, category, inspectionText });

export const MASSIF_POIS: PoiDef[] = [
  poi('tablica', 11958, -11052, 'Tablica przy parkingu', '„Zielone Oko 20 minut. Czarny Kaganiec 1 godz. 30. Śpiący Górnik 3 godz. 20, łańcuchy, nie w kapciach”. Ktoś dopisał: „W kapciach da się, sprawdzone, nie polecam”.'),
  poi('dziennik', 11631.5, -11190.5, 'Dziennik gości', 'Ostatnie wpisy. „Schodziliśmy po ciemku, żona ma rację” (podpis nieczytelny, żony czytelny). „Widziałem świstaka. Świstak widział mnie. Obaj udaliśmy, że nie” (Kazik z Huty). „12 lipca. Byłem na krzyżu i zostawiłem trochę soli za tych czterech. Kto ich jeszcze pamięta? Kwaśniok, emeryt”.', 'memory'),
  poi('krzyz', 11803.5, -12497, 'Żelazny krzyż', 'Na cokole wykute cztery imiona, trzy starły wiatr i sól: „…EK”, „…AN”, „…ZEF” i całe: TEKLA. Pod spodem: „Poszli przodkiem i nie wrócili. Kto ich policzy, niech zejdzie na próg”.', 'shrine'),
  poi('prog', 11782.5, -11872, 'Krzyż na progu', 'Mały krzyż z szyny kopalnianej. „Józefowi, Janowi, Frankowi i Tekli, która niosła im sól”. Imiona się zgadzają, gdy wie się, skąd je wziąć: ze sztolni, z wraku i z groty.', 'shrine'),
  poi('goprowka', 11986, -10988, 'Tablica GOPR', 'Stopień zagrożenia: „umiarkowany, turysta: znaczny”. Telefon na korbkę działa. Proszę nie dzwonić z pytaniem, czy daleko jeszcze.'),
  poi('bacowka', 12452, -9752, 'Bacówka Hanysów', 'Baca przenosi owce od czerwca do września i od trzydziestu lat obiecuje, że to ostatni sezon. Oscypek ma pieczęć z górniczym młotkiem, bo dziadek bacy fedrował.'),
  poi('grota', 12122, -11636, 'Grota Kryształowa', 'Ze sklepienia zwisają kryształy soli grube jak ramię. Latarnia budzi w nich żółte światło, które nie gaśnie od razu. Napis kredą: „Nie łamać. One liczą”.', 'memory'),
  poi('szybowiec', 12842, -13486, 'Wrak szybowca', '„Mucha” z aeroklubu, rok 1964. Pilot wyszedł o własnych siłach, co sam potwierdził na piśmie. Skrzydło zostało, bo nikomu nie chciało się go znosić.', 'ruin'),
  poi('sztolnia', 13410, -10990, 'Stara sztolnia', 'Obudowa z modrzewia, tory urywają się po dwunastu metrach. „Szukali soli w granicie. Znaleźli granit. Komisja uznała to za sukces rozpoznania”.', 'ruin'),
];

/** Skrzynki z solą (jednorazowe, zapis przez listę przeszukanych rekwizytów). */
export interface MassifCache { id: string; label: string; x: number; z: number; rewardSalt: number; rewardAmmo?: number; noteText: string; requires?: string[] }
const cache = (id: string, x: number, z: number, label: string, rewardSalt: number, noteText: string, requires?: string[]): MassifCache =>
  ({ id: `massif_cache_${id}`, x, z, label, rewardSalt, noteText, requires });

export const MASSIF_CACHES: MassifCache[] = [
  cache('sztolnia', 13424, -11006, 'Blaszanka w sztolni', 16, 'W środku sól i kartka od markowni: „Józef G., zjazd 6.00, wyjazd —”. Kreska postawiona mocno, aż przedarła papier.'),
  cache('szybowiec', 12856, -13508, 'Schowek w kadłubie', 18, 'Termos, sól i zdjęcie czterech osób przed szybem. Na odwrocie: „Janek, Franek, Józek i nasza Tekla”.'),
  cache('grota', 12136, -11656, 'Zawiniątko w niszy', 20, 'Chusta w kratę, a w niej bryłka soli i mosiężny numerek z lampowni: „Franciszek”. Ktoś tu o nim nie zapomniał.'),
  cache('kopieniec', 10742, -11262, 'Skrzynka pod stacją', 12, 'Sól w woreczku po bilonie i bilet ulgowy w jedną stronę.'),
  cache('sztygar', 9562, -12138, 'Puszka na Kopie Sztygara', 14, 'Wpisy zdobywców i garść kryształów. Jeden wpis to rachunek za benzynę.'),
  cache('imiona', 11778.5, -11868, 'Sól za czworo', 48, 'Kładziesz po szczypcie przy każdym imieniu. Pod kamieniem leży woreczek i list: „Temu, kto policzył. My już nie musimy wracać na przodek, skoro ktoś wie, że tam byliśmy”.', ['massif_cache_sztolnia', 'massif_cache_szybowiec', 'massif_cache_grota']),
];

const think = (id: string, x: number, z: number, title: string, subtitle: string, placeReflection: string): ContemplationSpotDef =>
  ({ id: `massif_zaduma_${id}`, title, subtitle, region: 'solnogrod', x, z, accessibleAtWater: 3, placeReflection });

export const MASSIF_CONTEMPLATION: ContemplationSpotDef[] = [
  think('oko', 11648, -11262, 'Głaz nad Zielonym Okiem', 'Woda, w której stoi cała góra', 'Góra w wodzie jest tak samo wysoka jak ta nad wodą i nikogo to nie obchodzi. Siedzę i pierwszy raz od dawna nie sprawdzam poziomu. Niech sobie stoi.'),
  think('kaganiec', 11762, -11880, 'Próg nad Czarnym Kagańcem', 'Cisza, w której słychać kroplę', 'Tu woda jest czarna, bo ściany nie dają jej nieba. Znam takie oczy. Trzeba usiąść obok i poczekać, aż coś się w nich odbije.'),
  think('krzyz', 11795, -12497, 'Pod krzyżem', 'Morze, miasto i mały komin Szyb-7', 'Z góry wszystko jest osobno: morze, miasto, kopalnia. Na dole mówili, że się nie da zobaczyć całości. Da się, tylko nogi potem bolą dwa dni.'),
  think('sztygar', 9540, -12165, 'Kopa Sztygara', 'Wiatr od Puszczy Solnej', 'Sztygar liczył ludzi przy zjeździe i przy wyjeździe. Cały zawód polegał na tym, żeby liczby się zgadzały. Jemu by tu pasowało. Widać wszystkich.'),
];
