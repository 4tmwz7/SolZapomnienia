/**
 * Rzeczy znalezione: gracz pokazuje mieszkańcowi przedmiot albo echo, które do niego należy.
 * Jedna krótka scena na osobę; po niej ustawiona jest flaga `gift_<npc>`.
 */
import type { DialogueNode, NpcId } from '../types/game';

export interface FoundThing {
  npc: NpcId;
  /** Wpis w Notatniku śledztwa: co i komu. */
  note: string;
  /** Znaleziony przedmiot albo wysłuchane echo. */
  clue: string;
  /** Zeznanie, bez którego scena zdradzałaby za dużo. */
  after?: string;
  offer: string;
  text: string;
  replies: ReadonlyArray<{ text: string; answer: string }>;
}

export const FOUND_THINGS: readonly FoundThing[] = [
  {
    npc: 'jozef',
    note: 'guzik Józefowi',
    clue: 'art_guzik_jozefa',
    offer: '[Pokaż guzik] Leżał w progu obory. Chyba twój.',
    text:
      'Mój. Od lat zapinam się na agrafkę. …Nitka szara. Widzi Wójcik? Do czarnego płaszcza szara. Wójcikowa przyszywała, na łodzi, w drodze do kapliczek. Czarnej nie miała, a powiedziała, że pod wodą i tak nikt nie zobaczy.',
    replies: [
      { text: 'Przyszyć ci go?', answer: 'Wójcik ma ręce od papieru, nie od igły. Sam przyszyję. Ale nitkę zostawię tę samą. Jest jej jeszcze na dwa razy, jak się oszczędnie.' },
      { text: 'Żartowała?', answer: 'Raz na rejs. Człowiek siedział tyłem, wiosłował i nie wiedział, czy wolno się śmiać. Teraz bym się zaśmiał. Niech Wójcik zapisze, że się zaśmiałem, tylko późno.' },
    ],
  },
  {
    npc: 'tomasz',
    note: 'list matki Tomaszowi',
    clue: 'art_list_matki',
    offer: '[Pokaż list] „Wrócę po żniwach”. Był w serwantce.',
    text:
      'Pisała go trzy razy. Dwa poszły do pieca. Ten schowała, bo wtedy ktoś zawołał z podwórka, żeby zdjęła pranie, że idzie deszcz. Wyszła na chwilę. Pranie zdjęła. Do listu już nie wróciła.',
    replies: [
      { text: 'Do kogo pisała?', answer: 'Zaadresowany, przeczytaj. To twój adres. Nie wysłała, bo nie miała znaczka, a pożyczać się wstydziła. Czterdzieści groszy. Tyle to kosztowało, że pomyślałeś, że zapomniała.' },
      { text: 'Które to były żniwa?', answer: 'Nie napisała. To było w niej najmądrzejsze. Jak nie powiesz, które żniwa, to się nigdy nie spóźnisz. Połóż go z powrotem. Jeszcze może zdążyć.' },
    ],
  },
  {
    npc: 'marek',
    note: 'zegarek księdzu Markowi',
    clue: 'art_zegarek_koscielnego',
    offer: '[Pokaż zegarek] Stanął na godzinie mszy. Znam się na przyrządach, jest sprawny.',
    text:
      'Zegarek Klemensa, mojego kościelnego. Sprawny, powiada pan? Bo on go zatrzymywał. Co niedzielę, palcem, żeby kazanie nie miało końca. Mówił, że dopóki ksiądz mówi, nikt nie musi wracać nad rzekę.',
    replies: [
      { text: 'I ksiądz o tym wiedział?', answer: 'Od pierwszej niedzieli. Mówiłem wtedy coraz dłużej i coraz gorzej. Ludzie spali, a Klemens stał przy dzwonie i trzymał palec na wskazówce. To było najlepsze nabożeństwo w tej parafii.' },
      { text: '[Nakręć zegarek i oddaj.]', answer: 'Chodzi. …Proszę posłuchać, jaki głośny. Położę go na kronice, przy piątym wersie. Niech chociaż jedna rzecz w tym domu przyzna się, która jest godzina.' },
    ],
  },
  {
    npc: 'irena',
    note: 'program Irenie',
    clue: 'art_program_kina',
    offer: '[Pokaż program] Ktoś dopisał ołówkiem seans, którego nie było.',
    text:
      'Trzecia osiem, w nocy. To pismo Gieni, mojej bileterki. Dopisywała go co wieczór, a rano gumką. Myślałam, że się myli. Kiedyś zostałam po godzinach i zobaczyłam, że stoi przy drzwiach z latarką i sprawdza bilety. Pustej sali.',
    replies: [
      { text: 'Co pani zrobiła?', answer: 'Wróciłam do kabiny i puściłam film. Co miałam zrobić? Kobieta miała widownię, a ja projektor. Następnego dnia powiedziała tylko: „Dziękuję, że ostro było”. Dbam o ostrość do dziś.' },
      { text: 'Ktoś przychodził?', answer: 'Rano w trzecim rzędzie było mokre jedno siedzenie. Jedno, zawsze to samo. Gienia nie sprzedawała na nie biletów. Mówiła, że to miejsce jest służbowe.' },
    ],
  },
  {
    npc: 'kowalczyk',
    note: 'kubek Kowalczykowi',
    clue: 'art_kubek_dyzurnego_mo',
    offer: '[Postaw kubek na biurku] Na dnie jest numer zmiany. Nie pański.',
    text:
      'Zmiana druga. Starszy posterunkowy Lipa. Miał mnie zmienić o dwudziestej drugiej i zadzwonił, że woda na rynku po kostki, więc się spóźni kwadrans. Zaparzyłem mu herbatę. Do protokołu: była gorąca.',
    replies: [
      { text: 'Dlatego pan nie wychodzi po zmroku.', answer: 'Regulamin mówi: posterunku nie opuszcza się przed przybyciem zmiany. Jest w nim wszystko, tylko nie to, ile się czeka. …Nie, proszę nie myć. Fusy są jego. Kubek mogę przestawić bliżej okna.' },
      { text: 'Zmiana przyszła. Ja postoję do rana.', answer: 'Pan jest hydrolog. Pan nie ma uprawnień. …Pan by naprawdę postał? Proszę podpisać tutaj, w rubryce „Zmianę przejął”. Tylko na próbę. Chciałbym zobaczyć, jak ta rubryka wygląda wypełniona.' },
    ],
  },
  {
    npc: 'stanislawa',
    note: 'kartę z sanatorium Stanisławie',
    clue: 'art_karta_sanatorium',
    offer: '[Pokaż kartę z „Brzeziny”] „Szum wody w uszach, pacjentka Z. W.”.',
    text:
      'Synku. To ja ją tam posłałam. Nie spała od września i chciałam, żeby choć raz przez tydzień ktoś inny nosił jej wodę. Lekarz przepisał krople do uszu. Krople! Wylała je do doniczki, a do mnie napisała, że paprotka świetnie słyszy.',
    replies: [
      { text: 'Budziła się o trzeciej osiem.', answer: 'Bo o tej się karmi. Każda matka by ci to powiedziała, a ordynator wpisał „nasłuchuje rzeki”. Uczeni ludzie. Siedziała w oknie i czekała, aż ktoś zapłacze, a wokół same brzozy.' },
      { text: 'Pomogło jej to?', answer: 'Wróciła po czterech dniach, piechotą. Powiedziała, że cisza tam za droga. I przyniosła mi szyszkę. Leży w wadze, na lewej szalce. Od czterdziestu lat ważę wszystko o jedną szyszkę za ciężko.' },
    ],
  },
  {
    npc: 'halina',
    note: 'kartkę z butelki Halinie',
    clue: 'art_butelka_z_wiadomoscia',
    offer: '[Pokaż kartkę z butelki] „Nie podpisuj za nas”. Z Lustrzanego Miasta.',
    text:
      'Znam to „p”. Z brzuszkiem do środka, jakby się wstydziło. Uczyła mnie pisać. …Proszę nie patrzeć, Zuzia, to do pani. Panie Wójcik, ona wiedziała, że podpiszą i tak. Nauczycielka zawsze wie, kto odpisze zadanie, a i tak je zadaje.',
    replies: [
      { text: 'Co z nią się stało?', answer: 'Sprawdziła obecność. Dwadzieścia trzy nazwiska, każde odpowiedziało „jestem”. Potem zamknęła dziennik i powiedziała, że lekcja będzie dzisiaj na dachu. Reszty mi nie opowiadano, bo byłam za mała. Dalej jestem.' },
      { text: '[Oddaj kartkę klasie.]', answer: 'Dzieci, otwieramy zeszyty. Temat: „Nie podpisuj za nas”. Podkreślamy linijką. Kto nie rozumie, niech przepisze dwa razy, bo to się przydaje dopiero później.' },
    ],
  },
  {
    npc: 'boleslaw',
    note: 'latarnię Bolesławowi',
    clue: 'art_latarnia_konca_skladu',
    offer: '[Pokaż czerwoną latarnię] Stała dwadzieścia metrów przed tunelem.',
    text:
      'Dwadzieścia? Przepis mówi sto. …Nie, proszę pana, ja się nie czepiam. Ja liczę. Skład stał w tunelu, woda szła torem, a ktoś zdjął ostatni sygnał i poszedł z nim w górę. Dwadzieścia metrów. Dalej już pewnie nie było po czym iść.',
    replies: [
      { text: 'Chciał ostrzec następny pociąg.', answer: 'Następnego nie było. Ja go zatrzymałem na semaforze, tylko nikt już tamtemu nie powiedział. Rozumie pan? Poszedł po nic. I to jest najporządniejsza rzecz, jaką zrobiono tej nocy na całej linii.' },
      { text: '[Zapal ją i postaw przy dźwigni.]', answer: 'Świeci. Czerwone znaczy „stój”, ale od tyłu znaczy „skład kompletny, nikogo nie zgubiliśmy”. Niech tu stoi. Od tyłu.' },
    ],
  },
  {
    npc: 'wladyslaw',
    note: 'łyżkę Władysławowi',
    clue: 'art_lyzka_z_napisem',
    offer: '[Pokaż łyżkę] Numer na trzonku jest wydrapany drutem.',
    text:
      'Drut w celi jest zabroniony. Melduję, że wiedziałem. Skrobał po apelu, godzinami, równo jak zegar. Miałem wejść i odebrać. Stawałem pod drzwiami i kaszlałem, żeby zdążył schować.',
    replies: [
      { text: 'Czemu numer, a nie imię?', answer: 'Imię bym musiał zarekwirować. Na numer był przepis. Zresztą proszę obrócić łyżkę. …Od spodu. Jedna litera, malutka. Tego w raporcie nie ma. Teraz pan też wie, to nas dwóch.' },
      { text: 'To pan kaszlał w echu.', answer: 'Chory byłem przez jedenaście lat. Tak mam w kartotece: przewlekły kaszel, niezdolny do służby nocnej. A ja prosiłem o nocne. Komendant myślał, że dla dodatku.' },
    ],
  },
  {
    npc: 'leon',
    note: 'zeszyt połowów Leonowi',
    clue: 'art_dziennik_polowow',
    offer: '[Pokaż zeszyt połowów] „Klucz, 40 deka. Blaszka, 12. Kubek, bez ucha”.',
    text:
      'Bo ryby się skończyły, a sieć trzeba suszyć. Rybacy z „Mielizny” wypływali dalej i ważyli, co przyszło. Raz przywieźli mi drzwi. Zwykłe, od spiżarni. Z kreskami na framudze, ile dziecko urosło. Powiesiłem je w latarni.',
    replies: [
      { text: 'Po co ważyli?', answer: 'Skup płacił od kilograma. A potem to się zrobiło z grzeczności. Jak coś ważysz, to przyznajesz, że jest. Ja też tak gadam do mgły: ile, skąd, dokąd. Uspokaja się.' },
      { text: 'Do jakiej wysokości były te kreski?', answer: 'Do klamki. Ostatnia świeższa niż reszta, ołówkiem, o palec nad klamką. Nikt się nie przyznał. Myślę, że ktoś po prostu dorysował mu jeszcze jeden rok.' },
    ],
  },
  {
    npc: 'henryk',
    note: 'plombę Henrykowi',
    clue: 'art_plomba_turbiny_1979',
    offer: '[Połóż plombę 04/79] Trzecia turbina nigdy nie stanęła.',
    text:
      'Proszę dać. …Obcęgi ręczne, od lewej. Wał drży co godzinę, a ja sześć lat piszę do ministerstwa, że to rezonans koryta. Odpisują, że dziękują za czujność. Oni ją po prostu przepięli. Ciągnie prąd do bunkra, a ja mam w dzienniku zero.',
    replies: [
      { text: 'Co zasilała?', answer: 'Równo co godzinę, przez cztery minuty. Tyle się przewija szpulę. Magnetofony, panie kolego. Cała zapora z czterdziestego siódmego, tyle betonu i tylu ludzi, żeby komuś się w piwnicy kręciła taśma.' },
      { text: 'Nie pomylił się pan. Słyszał pan dobrze.', answer: '…Wie pan, że nikt mi tego nie powiedział od wojny? Zapiszę to. Data, godzina, „drganie potwierdzone przez hydrologa”. I podkreślę. Dwa razy przeliczę i podkreślę.' },
    ],
  },
  {
    npc: 'ryszard',
    note: 'ostatnie wołanie Ryszardowi',
    clue: 'echo_radar_nocny',
    offer: 'Słyszałem ostatnie wołanie: „niech nie gasi lampy”.',
    text:
      'To szło otwartym tekstem? …Obywatelu, ja to odebrałem. Tylko na taśmie urwało początek, zostało mi „nie gasi lampy”. Wziąłem za rozkaz. Czterdzieści lat palę lampę nad stołem i co kwartał proszę o żarówki.',
    replies: [
      { text: 'To nie był rozkaz. To była prośba.', answer: 'Prośba. To wszystko zmienia. Z rozkazu mogą mnie zwolnić, a z prośby nie ma kto. …No to lampa zostaje. Ale od dziś palę ją dobrowolnie. Proszę odnotować.' },
      { text: 'Kto to nadawał?', answer: 'Stukał jak kolejarz, nie jak wojskowy. Miękko, z przerwą na rękawiczkę. Czekali w tunelu i pewnie widzieli moje okno. Jedno światło na całym brzegu. To chyba jednak coś zrobiłem w tej wojnie z wodą.' },
    ],
  },
  {
    npc: 'archiwista',
    note: 'rejestr Krystynie',
    clue: 'art_rejestr_poziomow_04',
    after: 'test_14',
    offer: '[Otwórz rejestr] Od listopada 1979 roku jedna ręka, jeden atrament. Czyja?',
    text:
      'Zauważył pan ogonek przy dziewiątce. Moja. Dyżurni mieli lepsze rzeczy do roboty, więc nazwiska dyktował dyrektor, a ja wpisywałam. Poziom, godzina, „bez uwag”. Raz przerwał dyktowanie i powiedział: „Tu zostawi pani puste”.',
    replies: [
      { text: 'A tam stoi jego nazwisko.', answer: 'Wpisałam. Kiedy wyszedł zapalić. Potem sprawdził pierwszą i ostatnią stronę, jak wszyscy dyrektorzy. To jedyna odważna rzecz, jaką wtedy zrobiłam, i zajęła jedenaście liter. Nikt jej nie przeczytał aż do dzisiaj.' },
      { text: 'W papierach jest tu pani od osiemdziesiątego siódmego.', answer: 'Od wtedy jestem kierowniczką. Przedtem byłam na zastępstwie. Protokolantka miała anginę, na trzy dni. Osiem lat, panie Wójcik. Proszę mi pokazać drugą taką anginę.' },
    ],
  },
  {
    npc: 'przeor',
    note: 'medalik bratu Ignacemu',
    clue: 'art_medalik_dziecka_1947',
    after: 'test_15',
    offer: '[Pokaż medalik] Imię jest zatarte. Sznurek nowy, a węzeł stary.',
    text:
      'Sznurek wymieniam co roku, na Zaduszki. Węzła nie ruszam. Zawiązała go ona, na tobie, mokrymi rękami. Wiesz, ile miałeś? Trzy kilo dwadzieścia. Zważyłem cię na wadze do świec, bo innej w katedrze nie było.',
    replies: [
      { text: 'Kto zatarł imię?', answer: 'Twoja matka. Kciukiem, przez całą drogę do wody, żeby rzeka nie miała czego przeczytać. Dlatego szukała potem na kubku miejsca na kciuk. Palce pamiętają, co robiły, nawet kiedy głowa już oddała.' },
      { text: '[Załóż medalik.]', answer: 'Za krótki. No tak. Rósłeś, a sznurek nie. …Daj, zdejmę ci. Dowiążę kawałek. Ten jeden raz nowy węzeł obok starego, chyba się nie pogniewa.' },
    ],
  },
];

export const giftFlag = (npc: string): string => `gift_${npc}`;

/** Dopina scenę do węzła powitalnego, gdy gracz ma już właściwą rzecz, a jeszcze jej nie pokazał. */
export function addFoundThing(nodes: Record<string, DialogueNode>, npcId: string, speaker: string, startId: string, flags: Record<string, boolean>): void {
  const thing = FOUND_THINGS.find((t) => t.npc === npcId);
  const start = nodes[startId];
  if (!thing || !start || flags[giftFlag(npcId)]) return;
  const end = [{ text: 'Wróćmy do rozmowy.', nextNodeId: startId }, { text: '[Pożegnaj się.]', nextNodeId: null }];
  nodes.found_thing = {
    id: 'found_thing',
    speaker,
    text: thing.text,
    choices: thing.replies.map((r, i) => ({ text: r.text, nextNodeId: `found_thing_${i}`, setsFlag: giftFlag(npcId) })),
  };
  thing.replies.forEach((r, i) => {
    nodes[`found_thing_${i}`] = { id: `found_thing_${i}`, speaker, text: r.answer, choices: end };
  });
  const offer = {
    text: thing.offer,
    nextNodeId: 'found_thing',
    requiresClue: thing.clue,
    requiresTestimony: thing.after,
    hiddenIfFlag: giftFlag(npcId),
    hideWhenLocked: true,
  };
  nodes[startId] = { ...start, choices: [offer, ...(start.choices ?? [])] };
}

/** Zdanie do Notatnika śledztwa o rzeczach, które wróciły do właścicieli. */
export function givenThings(flags: Record<string, boolean>): string {
  const given = FOUND_THINGS.filter((t) => flags[giftFlag(t.npc)]).map((t) => t.note);
  if (!given.length) return '';
  const last = given.pop()!;
  return `Rzeczy wracają do ludzi. Zaniosłem ${given.length ? `${given.join(', ')} i ${last}` : last}.`;
}
