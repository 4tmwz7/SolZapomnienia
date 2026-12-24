/**
 * Rzeczy znalezione: gracz pokazuje mieszkańcowi przedmiot albo echo, które do niego należy.
 * Jedna krótka scena na osobę; po niej ustawiona jest flaga `gift_<npc>`.
 */
import type { DialogueNode, NpcId, StorylineId } from '../types/game';

export interface FoundThing {
  npc: NpcId;
  /** Historia, do której notatnika trafia wpis; domyślnie Historia I. */
  story?: StorylineId;
  /** Wpis w Notatniku śledztwa: co i komu. */
  note: string;
  /** Znaleziony przedmiot albo wysłuchane echo; bez niego scenę otwierają same `flags`. */
  clue?: string;
  /** Rozmowy, które muszą się wcześniej odbyć (wszystkie). */
  flags?: readonly string[];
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
  {
    npc: 'wanda',
    story: 'case2',
    note: 'zwitek z lampy doktor Lis',
    clue: 'art_mine_lampa',
    after: 'mine_test_5',
    offer: '[Pokaż zwitek spod reflektora.] Był w lampie pani ojca.',
    text:
      'Papier śniadaniowy, ołówek kopiowy. Rozwijany wiele razy przez kogoś, kto miał mokre palce. …Przepraszam. Zawsze najpierw opisuję. „Ciemne jest tylko niezapalone”. Mówił to co wieczór, przy wyłączniku, a ja płakałam, bo myślałam, że to zagadka i nie umiem jej zgadnąć.',
    replies: [
      { text: 'Dlatego pracuje pani bez okien?', answer: 'W kadrach spytali, czy nie boję się pod ziemią. Powiedziałam, że nie, i zapaliłam lampkę na biurku. Pali się szósty rok. Dyspozytor co miesiąc upomina mnie za prąd. Teraz przynajmniej wiem, co mu odpisać.' },
      { text: 'Ktoś go rozwijał co wieczór.', answer: 'Dwadzieścia pięć lat czytał cudzy list, żeby nie zginął. Jeżeli go pan spotka, proszę powiedzieć, że doszedł. Opóźnienie w normie. Kartki z Krakowa idą podobnie.' },
    ],
  },
  {
    npc: 'zieba',
    story: 'case2',
    note: 'stary żart Ziębie',
    clue: 'echo_mine_wylom',
    after: 'mine_test_3',
    offer: 'Przy wyłomie słychać was obu. To o goleniu też.',
    text:
      '„Zarost jak drut”… To się nagrało? Tak się wtedy śmiałem, że mi hełm spadł. Ręka rozcięta do kości, za ścianą Bóg wie co, a my rżymy jak uczniaki. Od pogrzebu próbuję sobie przypomnieć, co mi powiedział na końcu, i ciągle wychodziło mi coś poważnego.',
    replies: [
      { text: 'Na końcu był żart.', answer: 'No to się nie bał. …Nie golę się, odkąd go pochowali. Myślałem, że z żalu. A ja mu po prostu trzymam dowód rzeczowy.' },
      { text: 'Może pan tam pójść i posłuchać.', answer: 'Nie. Raz wystarczy, od pana. Jak pójdę drugi raz, to usiądę, a jak usiądę, to pójdę i trzeci. Sól lubi takich, co siadają. Za trzy lata, na emeryturze. Wtedy wezmę kanapki.' },
    ],
  },
  {
    npc: 'kret',
    story: 'case2',
    note: 'imię Wrony Kretowi',
    clue: 'echo_mine_przebicie',
    after: 'mine_test_6',
    offer: 'Ten od kryształów ma na imię Kazimierz.',
    text:
      'Kazimierz. …Wrona? Ten z samego dołu listy? Panie, ja mu osiemnaście lat dawałem smalec bez cebuli, bo myślałem, że to duch, a duchom cebula szkodzi. Czterdzieści kryształów stoi u mnie na parapecie. Żona pyta, od kogo, a ja mówię, że od Skarbnika.',
    replies: [
      { text: 'Co mu przekazać?', answer: 'Że od jutra z cebulą. I niech powie, czy dosolone, jak trzeba. Przez osiemnaście lat nikt mi nie powiedział. W domu jedzą i milczą.' },
      { text: 'To on wyniósł doktor Lis z Hali Pomp.', answer: 'Czyli mój dynamit huknął, a on po nim posprzątał. To my jesteśmy spółka. Bez umowy, na smalcu. Jedyna, w jakiej byłem, gdzie nikt nie kazał mi poprawiać rachunku.' },
    ],
  },
  {
    npc: 'jadwiga',
    story: 'case2',
    note: 'wiadomość Jadwidze',
    clue: 'echo_mine_przebicie',
    after: 'mine_test_6',
    offer: 'Wiktor nie był tam sam. Ktoś zamknął mu oczy.',
    text:
      'Kto? …Nie, niech pan jeszcze nie mówi. Oddali mi go w zamkniętej trumnie i nikt nie umiał powiedzieć, czy miał oczy otwarte. Zapytałam kaprala. Zajrzał do papierów, jakby była na to rubryka. Od pogrzebu kładę się i patrzę w sufit za niego.',
    replies: [
      { text: 'Stary górnik z dołu. Kazimierz.', answer: 'Niech mu pan zaniesie ten słoik. Ogórki, tegoroczne. I niech pan powie, że słoik jest do zwrotu. Wtedy będzie musiał przyjść.' },
      { text: 'Mówił o tym cicho. Jak o dziecku.', answer: 'Ja z głosów żyję, proszę pana, pół życia na kablu. Jak pan mówi, że cicho, to wierzę. …Dzisiaj zgaszę światło wcześniej.' },
    ],
  },
  {
    npc: 'kazimierz',
    story: 'case2',
    note: 'kartkę Wiktora Kazimierzowi',
    clue: 'art_mine_strony',
    after: 'mine_test_4',
    offer: '[Pokaż kartkę Wiktora.] „Lamp jest dziesięć, nazwisk jedenaście”.',
    text:
      'Siódemki z kreską. To ten, co pukał. Chodził po Zrobach i zanim gdzieś wszedł, stukał dwa razy w obudowę, jak do pokoju. Raz mu odpukałem. Zapisał godzinę i poszedł. Nie krzyczał, nie świecił po kątach. Zostawił termos.',
    replies: [
      { text: 'Czemu się pan nie odezwał?', answer: 'Odwykłem. Jak człowiek trzy dni puka i nikt nie otwiera, to potem, kiedy pukają do niego, nie wie, co się mówi. „Proszę” się mówi. Przypomniało mi się dopiero wieczorem.' },
      { text: 'Szukał pana, a nie dowodu.', answer: 'Wiem. Dowodu się nie częstuje herbatą. Z miętą była. Termos umyłem, stoi za trzecią lampą. Jak będziesz szedł na górę, oddaj wdowie. Powiedz, że szczelny.' },
    ],
  },
  {
    npc: 'kowal',
    story: 'capital',
    note: 'kasztany burmistrzowi',
    clue: 'art_cap_kasztany',
    after: 'cap_test_3',
    offer: '[Oddaj torebkę.] Została na ławce. Numer sto pięćdziesiąt siedem.',
    text:
      'Zwykle zabiera je dozorca, dla wiewiórek. Melduje mi potem, że przytyły. Wie pan, że nacinam je w pracy? Na sesjach. Rada myśli, że notuję. Nożyk do map, krzyżyk, dwa milimetry. Głębiej nie wolno, bo środek wysycha.',
    replies: [
      { text: 'Po co numery?', answer: 'Słupek bez numeru to kamień, a czwartek bez numeru to starszy pan na ławce. Poza tym ona kiedyś zapyta: „Długo czekałeś?”. Nie powiem, że długo, bo to brzmi jak pretensja. Podam liczbę.' },
      { text: '[Zjedz jednego. Jest zimny.]', answer: 'I jak? …Niech pan nie kłamie, widzę. Jak kreda. Zimnego jeszcze nikt ze mną nie jadł. Ona by się nie gniewała, kazałaby panu tylko popić.' },
    ],
  },
  {
    npc: 'maja',
    story: 'capital',
    note: 'nazwisko do rękawic Mai',
    flags: ['bond_maja_3', 'bond_radecki_2'],
    offer: 'Wiem, kto pożyczył twojemu ojcu rękawice.',
    text:
      'Nie mów. …Dobra, ja powiem, a ty kiwnij. Numer siedem, cztery, zero, dwa, dziewięć. Służbowe. Wielka łapa, lewa wytarta od smyczy. A na każdej konferencji stoi przede mną facet z czerwonymi, popękanymi rękami i ja o nim piszę „szafa w mundurze”. Kiwnij, Hydro.',
    replies: [
      { text: '[Kiwnij głową.]', answer: 'Cholera. Czyli dał rękawice i zamknął drzwi. Tymi samymi rękami. Nie podziękuję mu i nie dam mu w zęby. Kupię włóczkę. Zrobię mu najbrzydsze rękawiczki w województwie i niech w nich, drań, chodzi.' },
      { text: 'Nie upomina się o nie.', answer: 'I dobrze, bo są moje. Jedna jest twoja, do kwietnia. Ale sprostowanie dam. Dwa wiersze, drobnym drukiem: „Szafa ma na imię Wiktor”. Reszta zostaje w druku tak, jak była. Zapracował.' },
    ],
  },
  {
    npc: 'helena',
    story: 'capital',
    note: 'cztery minuty z Wiednia Helenie',
    clue: 'echo_cap_wieden',
    after: 'cap_test_9',
    offer: 'Słyszałem pani rozmowę z Wiedniem. Razem z altówką.',
    text:
      'Miałam monet na cztery minuty. Punkt pierwszy: fałszował. Punkt drugi: fałszuje od siedemdziesiątego czwartego, zawsze w tym samym miejscu, i doskonale o tym wie. Zapytałam kiedyś, dlaczego tego nie poprawi. Odpowiedział, że wtedy nie miałabym po co się odzywać.',
    replies: [
      { text: 'Wie, do czego służą jego guziki?', answer: 'Powiedziałam, że do teatru. Do każdego dołączył karteczkę, jak dbać o kryształ. Zrobiłam z tego podsłuch. Karteczki mam w szufladzie, wszystkie. Po niedzieli napiszę mu prawdę. Długo będę szukała znaczka.' },
      { text: '[Podaj jej garść drobnych.]', answer: 'To jest… siedem minut. Gdyby mówić szybko. Z nim nie umiem szybko. Proszę się odwrócić, szukam chusteczki. …Dziękuję. Już.' },
    ],
  },
  {
    npc: 'sowa',
    story: 'capital',
    note: '„dobry wieczór” z parku Kamilowi',
    clue: 'echo_cap_migawka',
    after: 'cap_test_4',
    offer: 'W parku słychać, jak mówisz mu „dobry wieczór”.',
    text:
      'To się nagrało? …No tak. Alejkę sypią solą. Mówiłem szeptem. Czternaście kroków, wiatr od niego, fontanna na pełnym ciśnieniu. Policzyłem, że nie usłyszy. Nie policzyłem chodnika.',
    replies: [
      { text: 'Po co mówisz, skoro ma nie słyszeć?', answer: 'Procedura. Jak wchodzisz na czyjąś częstotliwość, to się przedstaw. Nawet jeśli tamten ma wyłączony odbiornik. Inaczej to jest podsłuch.' },
      { text: 'Kiedyś ci odpowie.', answer: 'Wtedy upuszczę aparat. Ćwiczę, co dalej. Mam „dobry wieczór” i mam „przepraszam”. Nie wiem, co idzie między nimi. …Pogoda? Ludzie mówią o pogodzie, tak?' },
    ],
  },
  {
    npc: 'radecki',
    story: 'capital',
    note: 'recenzję psa komisarzowi',
    clue: 'echo_cap_radecki',
    after: 'cap_test_2',
    offer: 'Słyszałem, jak ćwiczy pan przemówienie. Na psie.',
    text:
      'Paragraf jest wymagającym odbiorcą. Przy pierwszej wersji ziewnął. Przy drugiej wyszedł. Skreśliłem „i praca”. Nie jestem przeciw pracy. Ale wyszedł.',
    replies: [
      { text: 'On nie słyszy, panie komisarzu.', answer: 'Od roku. Patrzy na usta. Dlatego mówię wyraźnie i krótko. Wyborcy też mogliby patrzeć na usta, ale patrzą na mundur.' },
      { text: 'Kowal mówi czterdzieści minut.', answer: 'I ludzie pamiętają, że miał ładny głos. Moje zapamiętają w całości. Proszę mu tego nie powtarzać. Gotów skrócić.' },
    ],
  },
  {
    npc: 'bogdan',
    story: 'capital',
    note: 'śrubkę Bogdanowi',
    clue: 'art_cap_szkic_syreny',
    offer: '[Podaj mu śrubkę M6.] Leżała przy szkicu. Zimna.',
    text:
      'Dawaj, dawaj, do kieszeni ją. Zimnej nie wkręcisz, gwint się obraża. …Wiesz, czemu ją wtedy wykręciłem? Kazali ciąć, a ja pomyślałem: niech im choć jednej zabraknie do kompletu. Żaden ze mnie złodziej. Wziąłem ją w zastaw.',
    replies: [
      { text: 'Lusia o niej wie?', answer: 'Znalazła ją w praniu, w sześćdziesiątym, zimą. „Bogdan, od czego to?”. Mówię, że od morza. Nie dopytywała, tylko wszyła mi w spodnie osobną kieszonkę. Małą. Na jedną śrubkę.' },
      { text: 'Pasuje do auta, którego nie ma.', answer: 'Tak mówi ministerstwo. A gwint mówi co innego, popatrz: czysty, ani śladu rdzy. Rzeczy do niczego niepotrzebne rdzewieją od razu. Lusia każe mi to zapisać, bo jutro zapomnę, jakie to było mądre.' },
    ],
  },
];

export const giftFlag = (npc: string): string => `gift_${npc}`;

/** Dopina scenę do węzła powitalnego, gdy gracz ma już właściwą rzecz, a jeszcze jej nie pokazał. */
export function addFoundThing(nodes: Record<string, DialogueNode>, npcId: string, speaker: string, startId: string, flags: Record<string, boolean>): void {
  const thing = FOUND_THINGS.find((t) => t.npc === npcId);
  const start = nodes[startId];
  if (!thing || !start || flags[giftFlag(npcId)] || thing.flags?.some((f) => !flags[f])) return;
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
export function givenThings(flags: Record<string, boolean>, story: StorylineId): string {
  const given = FOUND_THINGS.filter((t) => (t.story ?? 'main') === story && flags[giftFlag(t.npc)]).map((t) => t.note);
  if (!given.length) return '';
  const last = given.pop()!;
  return `Rzeczy wracają do ludzi. Zaniosłem ${given.length ? `${given.join(', ')} i ${last}` : last}.`;
}
