# Stan projektu i zasady

Stan na 24 grudnia 2026.

## Na co uważać w kodzie

- **Cykliczne importy** (Terrain, CapitalWorldBuilder, SceneBuilder, landTrees, GameStore, data/jobs). Nie licz niczego z importowanych danych na poziomie modułu. Taki błąd ujawnia się czasem dopiero w wersji produkcyjnej, jako pusty ekran, więc przed wydaniem zawsze uruchom gotowe `dist/`.
- **Zapis wczytuje się w `bootstrap()`** (`gameStore.load()`), nie w konstruktorze. Wcześniej czytał go konstruktor singletona, `sanitizeSave` trafiał na niezaładowane jeszcze dane, wyjątek ginął w `catch` i „Kontynuuj” zaczynało od zera.
- **Zapis gry:** każde nowe trwałe pole dodaj w `GameStore` do `cloneSave` i `sanitizeSave`.
- **Ulice Solnogrodu:** jedynym źródłem jest `src/data/cityStreets.ts`; budynki, ruch i mapa z niego korzystają.
- **Rzeźba terenu:** wyżyny, wzgórza i doliny rzek liczy `src/engine/uplands.ts` (`uplandAt` dla województwa, `cityY` dla gruntu Solnogrodu). W mieście nie ma jednej wysokości: wszystko, co stawiasz, bierze `cityY(x, z)` albo `getTerrainHeight`. Miejsca, które muszą być równe (place, zakłady, wsie), dostają w tym pliku płaski taras. Dolina Przypławia, autostrada, lotnisko i masyw są z tej rzeźby wyłączone.
- **Skarpy, wąwozy i grunt:** kształt daje `bluffAt` i `ravineAt` (uplands.ts), a trawę, glinę i skałę maluje w pikselu `patchFields` (landTerrain.ts) według stromizny. Atrybut `aField`: x pole, y naturalny grunt, z dno wąwozu (−1 w lesie). Głazy i zarośla na skarpach stawia LandscapeBuilder.
- **Miasteczko „Słone Piaski”:** plan (ulice, działki, place) leży w `SeasidePlan.ts` i korzystają z niego zabudowa (`SeasideTown.ts`), kolizje, trawa, nawierzchnia, nawigacja, minimapa i mapa. Płaski taras i prosty brzeg wyznacza `TOWN` w `SeaBuilder.ts`; ten sam wzór brzegu jest w GLSL. Stary kurort (molo, dom wczasowy, domki, parking) buduje dalej `ResortBuilder.ts`.
- **Bohater w walce:** pozę ciosu i broń w dłoni nakłada `poseAttack` (SceneBuilder.ts) na podstawie `playerAttack` z silnika. Ruchome części doczepiane do postaci muszą mieć `userData.dynamic = true`, inaczej scalanie brył przyklei je do świata.
- **Bliska płaszczyzna kamery** zależy od widoku (`updateNearPlane` w Engine.ts); stałe 15 cm powodowało migotanie wody oglądanej z gór.
- **Nawigacja i minimapa:** trasę po drogach liczy `NavRoute.ts` na grafie z `RoadGraph.ts`; nową drogę dopisz w `extraRoads()`. Kafle rzeźby terenu na mapach robi `ReliefTiles.ts`, przyczepność i opory podłoża `VehicleSurface.ts`.
- **Liczba świateł w scenie jest stała.** Ukrycie lampy zmienia ich liczbę i wymusza przebudowę shaderów (przycięcie). Zmieniaj jasność, nie widoczność.

### Wspólne klocki świata

Zanim coś zbudujesz od nowa, sprawdź te moduły; dają od razu fakturę, kolizje i poziomy szczegółów.

- **Bryły i miejsca:** `Kit` w `wildKit.ts` (bryły z kolizją, `boulder()` to głaz), `placeProps`, `szybYard.ts` (obejścia Osady Szyb-7), `farmstead.ts` (Złoty Kłos), `parkedCars.ts` (wszystkie parkingi).
- **Faktury:** `weathering.ts` (`weatherMaterial`, `Skin.Rock`, `boulderSkin`, `leafySkin` dla żywopłotów), `shopDisplay.ts` (wystawy i firanki, wspólne dla stolicy i miasteczka nad morzem), `creatureSkin.ts` (przeciwnicy: skała, tkanina, szlam; wzór liczony z położenia w bryle, więc nie pływa).
- **Nawierzchnie:** `paving.ts`, rodzaje w `SURF`, deszcz w `rainOnRoads` (bruk doliny bierze go w Shaders.ts). Plac bez osi podaje połówkę 1e5, inaczej punkty z |z| > 1000 wpadają w „pobocze”. Droga polna (`TRACK`) ma brzeg wycinany w pikselu.
- **Roślinność:** `treeKit()` to jedyne drzewa w województwie. Runo ma rodzaje 0–10 w `COVERS` i `coverPools` (8 = wrzos według `heathAt`, 9 i 10 = grzyby). Podszyt: `underwood()`. Udział trawy w dolinie daje `valleyTurf`, w mieście `cityLawn.ts`.
- **Postacie:** twarze i dłonie `Head.ts`, zwierzęta `critterModels.ts`, tłum z dwoma poziomami `CrowdKit.ts`. `twoFaced.ts` robi szyldy czytelne z obu stron.

### Pułapki znalezione przy pracy nad mapą

- Łatki na `#include <color_fragment>`: późniejsza łatka wykonuje się WCZEŚNIEJ. Miasto kończy kolor dopiero przy `<roughnessmap_fragment>` (`cgHard`).
- Panorama w `SceneBuilder.ts` to tylko podkład na −60 m; wyżej zalewa doliny rzek czarną taflą. Kraj za granicą mapy (wzgórza, pola, kępy lasu) rysuje `FarView.ts` funkcją `beyond`: zaczyna od wysokości ostatniego kafla, więc na skraju świata nie ma ściany ani pustki.
- Tafla rozlewiska idzie za graczem, a poza doliną staje w środku i się rozciąga (`overlook` w SceneBuilder), żeby było ją widać w całości z góry.
- `nearestStreet` przy remisie na skrzyżowaniu może wskazać dowolny z dwóch odcinków.
- Pomiar klatek ze sztucznym zegarem: zegar musi iść także w trakcie klatki, inaczej budżety na `performance.now()` nie działają i wychodzą fałszywe skoki.
- **Kamera:** `camPitch` < 0 w widoku z tyłu to patrzenie w górę (do −1,2 rad); kamera nie schodzi pod grunt, tylko się obraca. We wnętrzach z oczu bohatera zakres to ±86°.
- **Wysokość gruntu = widoczna siatka.** `getTerrainHeight` w każdej strefie (dolina, województwo, Góra Solna, autostrada) ma zwracać dokładnie trójkąty siatki, a nie wzór, z którego powstała. Inaczej postacie, trawa i auta wiszą albo toną.
- **`InteriorBuilder.cyl`** ustawia bryłę według dolnej krawędzi, także po obrocie. Walec leżący dostaje `y - h / 2`.
- **`WorldLifeSites.buildCell`:** odrzucony stragan albo ławka zabiera ze sobą szyld, sprzedawcę i siedzących.
- **Opaska łuku** (`archBand`) musi być kilka centymetrów węższa niż otwór w murze (`ogive`), bo wspólna płaszczyzna migocze.
- **Mgła góry** (`thinFog`) jest osłabiona dopiero od pewnej wysokości; u podnóża musi być taka jak na polach obok.
- **Próbkowanie terenu nie może wchodzić samo w siebie:** `nearLine`, `nearPond`, `nearFlow` i podobne oddają wspólny obiekt bez alokacji. Przepisz z niego liczby, zanim zapytasz teren o cokolwiek jeszcze.
- **Skały w masywie:** po ścianie stromszej niż ok. 52° się nie wchodzi (`cliffBlocks`, z wyjątkiem żlebów), auta mają tam własne ściany, a kamera podnosi się nad zbocze.
- **Skraj doliny:** brzeg na linii 1400 m leży na odcinkach siatki krain (`landGridSpan`), a od 1160 m `getTerrainHeight` czyta trójkąty siatki (`VALLEY_CELLS`). Zmiana oczka jednej z siatek musi przejść przez te dwa miejsca.
- **Szwy stref:** wysokość po obu stronach granicy musi być ta sama. Góry schodzą na odcinki siatki krain w `seamFix`, dolina do skarpy autostrady w `sampleRaw` (`HIGHWAY_SLOPE`), a granice stref bierz ze stałych `CUT_*`, nie z liczb wpisanych z ręki. Kolor gruntu przy granicy dopasowuje drugi argument `mottleGround`.
- **Shader ziemi:** nachylenie bierz z wygładzonej normalnej, nie z `dFdx` (kanciaste łaty). Nie mieszaj współrzędnych świata (`mix(x, z, k)`), tylko gotowe wzory: przy wartościach rzędu kilometrów wychodzi z tego ziarno.

- **Punkty interakcji:** wygrywa najbliższy; niezabrany trop (`CLUE_PULL`) i drzwi (`DOOR_PULL`) liczą się jak bliższe. Dwa punkty w tym samym miejscu zasłaniają się nawzajem (tak zablokowane było wejście do Archiwum Obiektu 04).

### Kopalnia S-47

Plan 9,5 × 10,4 km, 61 km chodników, 16 komór i 13 wielkich grot, od 0 do −350 m. Wszystko jest w jednym wnętrzu (`kopalnia_s47`), a gracz widzi najwyżej kilkaset metrów, więc groty i wnęki powstają dopiero w pobliżu.

- **Dane:** `mineData.ts` (komory, groty `MINE_HALLS`, chodniki, tory, postacie, tropy). Komorę przenosi się razem z jej postaciami, tropami i punktami akcji.
- **Wysokości i kolizje:** `mineLevels.ts` to jedyne źródło. Każdy węzeł torów ma poziom w `LEVELS`; chodnik ma profil wysokości, zakrętów i szerokości próbkowany co 10 m (`CELL`). Grunt: `mineGround(x, z, y)` (kładka liczy się tylko temu, kto na niej stoi), krok: `mineCanStep`, ściany chodnika: `mineSlide`, tor: `railPoint`. Bryła, wagonik, gracz i kamera czytają to samo.
- **Kładka** musi zachodzić na przyczółek o jedno oczko siatki dna, inaczej w szwie zostaje szczelina nie do przejścia.
- **Załogi komór:** `mineRooms.ts` (ludzie i sprzęt dostawione do wyposażenia z `MineBuilder`; Stare Zroby i Skarbiec mają być puste). Otwiera je ten sam `BayStreamer` co wnęki.
- **Bryły:** `mineCaverns.ts` (skorupa groty, dno, filary, światło reflektorów policzone w wierzchołkach), `mineWorks.ts` (wyposażenie grot), `mineBays.ts` (wnęki z ludźmi, 13 scen), `MineBuilder.ts` (chodniki, komory, kolejność budowania).
- **Górnicy:** `mineCrew.ts` + tryby 10–15 w `CrowdKit.ts` (kilof, wiertarka, pchanie wózka, łopata, wskazywanie, klęczenie). Tłum pod ziemią korzysta z `InstanceCulling`, dlatego `renderFrame` woła go też w kopalni.
- **Materiały `metric`:** kamera ustawiona idealnie wzdłuż płaszczyzny daje zerowe pochodne; normalna z wypukłości wraca wtedy do gładkiej (inaczej czarne plamy).

### Fabuła
- **Sceny filmowe:** teksty w `CutscenePlayer.ts`, trasa kamery i pora w `Engine.ts` (`CINEMATIC_PATHS`, `startCinematicCutscene`), wyzwalacze w `main.ts` (subskrypcja zeznań, `openStory`). Sceny po zeznaniach czekają w kolejce `storyCutscenes` na zamknięcie Kodeksu; każda czeka na czarnym ekranie, aż okolica się zbuduje. Widoczność z wysokości liczy `applyAltitudeView` z miejsca kamery.
- **Notatnik śledztwa:** `src/data/recap.ts`. Nowe zeznanie wymaga jednego zdania i jednego pytania; zdanie może zależeć od flagi wyboru.
- **Zapis w pliku .json:** `src/systems/saveFile.ts` (format, sprawdzanie, pobieranie, autozapis), przyciski w menu, Kronice i Opcjach, spięcie w `main.ts` (`saveToFile`, `loadSaveText`). Postęp trzymany poza `SaveData` w osobnym kluczu localStorage dopisz do `EXTRA_KEYS`. Przy wczytywaniu najpierw `resetWorldForNewRun`, potem import, bo reset nadpisuje pozycję gracza.
- **Oddane rzeczy:** `src/data/foundThings.ts`: krótkie sceny, w których gracz oddaje znaleziony dowód właścicielowi (jedna na postać, flaga `gift_<npc>`). Dokłada je `openDialogue`, zdanie trafia do Notatnika. Wybór z `hideWhenLocked` jest ukryty, dopóki brakuje któregokolwiek warunku, także dowodu.

- **Noc Obecności (finał):** treść w `src/data/finale.ts`, przebieg w `ui/FinaleController.ts`. Stan to flagi `final_*`: `final_start`, `final_tasma_<rzeka|kopalnia|miasto>`, `final_end_<imiona|mikrofon|cisza|centrala>`, `final_emisja` (przerywnik już był). Taśmy dopina do rozmów `addFinaleTape`, epilog składa `resolveFinale` z zakończeń trzech historii i głosów ze wsi. Nowe zakończenie którejkolwiek historii wymaga wpisu w tabelach `RIVER`/`MINE`/`CITY` i `E_*`. Przerywnik zmienia ujęcia w trakcie: `CutscenePlayer` zatrzymuje zegar, gdy `hold` zwraca prawdę.

### Wsie

- **Układ i mieszkańcy:** `data/villages.ts` (ulice, domy, drzewa, rozmowy, stany `wies_<id>_sprawa|gotowe|glos`), bryły placów w `engine/villageSpots.ts`. Zabawy bez DOM-u w `ui/prl/villageGames.ts` (klasa `VillageGame`), okno i podpowiedzi [E] w `ui/VillageController.ts` (prefiks `wies:`).

### Sklepy GS i klasyki PRL

- **Cztery sklepy na wzgórzach** (Szosa Nadmorska, Brzozówka, Zdrojowa, Masztowa): miejsca i układ podwórka w `data/hillShops.ts` (bez importów, `hillAt` przelicza punkt podwórka na świat), bryły w `engine/hillShops.ts`. Plac wyrównuje `onHillPad` w CapitalWorldBuilder, nakładany na sam koniec: pas pod drogę nadpisuje zwykłe tarasy z `sites()`. Sklep stawiaj tylko tam, gdzie sama droga jest równa na ok. 60 m, albo na jej końcu (`end`).
- **Zabawy:** panel `ui/PrlFunController.ts`, zasady bez DOM-u w `ui/prl/capsRace.ts` i `ui/prl/pinball.ts`, trasy kapsli w `data/capsStages.ts` (ta sama trasa jest narysowana kredą na podwórku), kreskówka w `engine/filmReel.ts` (ekran w świecie i seans), historyjki w `data/prlFun.ts` i `ui/prl/strips.ts`. Stan: `SaveData.prl`. Trudność kapsli i flippera (`FUN_LEVELS`) jest wspólna; przeciętny gracz z automatu wygrywa kapsle w 79 / 61 / 19 % wyścigów.
- **Podpowiedzi [E]** ze zleceń i z zabaw składa `main.ts` w jedną listę dla `setJobSpots`. Prefiks `job:` obsługuje JobsController, `prl:` PrlFunController, `wies:` VillageController, `final:` FinaleController.
- **Butelki na skup** (`bottleSpots`) stoją przy stacjach, sklepach i chatkach. Przesunięcie takiego punktu przesuwa też butelkę, więc sprawdź, czy nie wpadła w ścianę.

### Walka

- **Odporność na przerwanie** (`poiseTimer`): zwykły cios przerywa atak wroga raz na 2,4 s (Stróż 3,4 s, boss 5 s). Bez tego seria łomem nie dopuszczała nikogo do głosu, a bossowie nie używali umiejętności. Lampa przerywa zawsze.

### Woda, mgła i niebo

- **Lustro wody:** w dolinie `currentWaterHeight`, poza nią `openWater(x, z)` z `landTerrain.ts` (rzeki, strumienie, stawy, jeziora). Mgła przyziemna leży na tym, co wyższe: gruncie albo wodzie, i nosi ze sobą małą mapkę wysokości.
- **Wstęgi wody** (`flowGeometry`): po wewnętrznej stronie zakola wstęga jest zwężana, a strumień przy ujściu znika pod taflą rzeki (`covered`). Dwie półprzezroczyste tafle jedna na drugiej dają ciemny wielokąt.
- **Morze:** przy brzegu gęsty płat, dalej niż 700 m od lądu kwadrat idący za graczem. Daleka toń musi wtedy leżeć 3 m niżej, inaczej wystaje między falami.
- **Pogoda na niebie:** `uAtVeil` zasnuwa kopułę (deszcz, burza solna, częściowo mgła) kolorem `uAtDeck`, a wysokie góry rozpływają się w `uAtUp`, nie w jasny horyzont.
- **Światełka z daleka** (maszt, lotnisko) robi `roundLights`; zwykły punkt o stałym rozmiarze to z kilku kilometrów kwadrat większy od masztu.

### Drogi i nawigacja

- **Osie dróg** są w kilku miejscach: ulice (`data/cityStreets.ts`), szosy (`data/wildlands.ts`, `data/massif.ts`), łączniki do A-47 (`data/linkRoads.ts`, bez importów), drogi doliny (`TERRAIN_CORRIDORS`, rodzaj `road`). `NavRoute.network()` łączy je w jeden graf; nowa droga musi tam trafić, inaczej GPS poprowadzi na przełaj. Ulice wsi też tam są, bo spinają drogi polne. Do Jodłowa prowadzą polne drogi z siatki `wilderness()`, dopisane tymi samymi wzorami (`polna_*`); na polach „Złotego Kłosa” ta siatka nie jest rysowana, więc trasa idzie ich skrajem.
- **Zanim coś postawisz przy drodze**, sprawdź `onRoadway(x, z, zapas)` w mieście, a w dolinie odległość od osi korytarza. Punkty z `data/world.ts` też mają kolizje: tabliczki, echa i postacie potrafiły zamknąć jezdnię.
- **Nic nie stoi na jezdni ani na torach:** oprócz `onRoadway` pytaj `onRondo`, a przy kolei `onRail`. Zapas liczony jest od krawędzi całego modelu (korony, daszku), nie od jego środka.
- **Drogi polne przez wodę** mają mosty i przepusty (`farmTrack`, `FARM_BRIDGES`, `landDeck`), a te same wzory dróg są w `NavRoute.ts` (`pola_*`). Stawy trzymaj z dala od leśnych dróg.
- **Kursy** taksówki i kuriera biorą przystanki z `data/fares.ts`; punkt musi leżeć na pasie ruchu, a czas liczy się z długości trasy GPS, nie z odległości w linii prostej. Bramki rajdów stoją na osi jezdni.
- **Dojazd na postój pod Górą Solną** (`TRAILHEAD_PATH` w `data/linkRoads.ts`) omija las strefy autostrady i ma swój odcinek w grafie GPS.
- **Nazwa miejsca na karcie** poza doliną i miastem pochodzi z `areaName` w `Minimap.ts`, bo dla fabuły całe województwo to jeden region `solnogrod`.
- **Najazdy na mosty:** rzadka siatka gruntu gubi wąski nasyp, więc `landDeck` i `wildDeck` dostają wysokość gruntu i za pokładem schodzą do niej łagodnie (`DECK_RAMP`). Bez tego przy drodze do Brzozówki był próg 1,3 m, na którym auto wyskakiwało.
- **W granicach miasta rządzi `cityY`**: domy i ulice stoją na tym wzorze, więc teren nie może być tam niczym podnoszony.

## Telefon i paczki

- `src/mobile/` działa, gdy urządzenie ma tylko dotyk albo adres ma `?mobile=1` (`IS_MOBILE`). `TouchUi.ts` to cały HUD telefonu, `mobile.css` układ i wygląd okien; nic z tego nie rusza wersji komputerowej.
- **Pion:** układ to jeden blok `@media (orientation: portrait)` na końcu `mobile.css`; kąt widzenia poszerza `widenForPortrait` w `Engine.ts`. Obrót blokuje menu telefonu, w aplikacji przez `MainActivity.Bridge.setOrientation`.
- Przyciski dotykowe wysyłają zwykłe klawisze (`tapKey`), a gałka i pedały piszą do `engine.touch`.
- Teksty o klawiszach podmienia `touchText.ts`. Nowy napis w stylu „wciśnij [E]” zadziała sam; sterowanie opisane słowami („W/S gaz”) trzeba tam dopisać.
- `desktop/` i `android/` pakują gotowe `dist/`, więc najpierw `npm run build`.
- **Numer wersji** ma jedno źródło: `desktop/package.json`. Przy wydaniu serwer wpisuje tam numer z taga, ale podbij go też w repozytorium, bo paczka zbudowana ręcznie ze starym numerem sama się „zaktualizuje” do wydania.
- **Aktualizacje:** `desktop/updater.cjs` i `Updater.java` robią to samo (API GitHuba, SHA-256, podmiana), stany wysyłają do `src/ui/UpdateController.ts` przez `window.solUpdate`. Zmiana stanu musi trafić do wszystkich trzech.
  Wydanie musi mieć tag `vX.Y.Z`, być oznaczone jako najnowsze i mieć pliki o końcówkach `-windows.exe`, `-linux-x86_64.AppImage`, `-android.apk`; inaczej starsze gry go nie zobaczą. Repozytorium musi zostać publiczne.
  Próba: `node desktop/test-paczki.mjs <paczka> ekran.png <inna paczka>`.

## Wydajność

- **Test płynności:** `ui/BenchmarkController.ts`. Sceny w `SCENES`, profile od najlżejszego w `LADDER`. Numer wersji w wyniku bierze z `src/version.ts`, a ten z `desktop/package.json`.
- **Latarnie w mieście** nie są światłami (ich liczba musi być stała): `pool()` w `CapitalWorldBuilder.ts` kładzie na jezdni plamę światła.
- **Drobnica z daleka:** paczki brył mają `piece` (największa bryła w metrach). Poza 700 m znikają, gdy ta bryła ma niecałe dwa piksele; przeciwnicy znikają po 260 własnych wysokościach. Widok z Góry Solnej: 740 → 316 wywołań rysowania.
- **Daleki plan doliny:** `terrainFar` w `SceneBuilder.ts` skleja kafle najdalszego poziomu po 4 × 4. Las na stokach musi mieć tę samą mgłę co grunt, a kopuła nieba leżeć za przeciwległymi stokami, inaczej drzewa stoją ciemne na bieli.
- **Granice stref:** trawę po obu stronach styku maluje jeden wzór `meadowGlsl` (`mottleGround` w strefach, `borderMeadow` w terenie województwa).
- Miasteczko nad morzem buduje się dopiero w pobliżu, a siatki są pakowane (`packGeometry.ts`).

- `SceneMatrices.ts` przelicza macierze tylko widocznych i poruszonych obiektów. Gdy ręcznie zmieniasz `object.matrix` przy `matrixAutoUpdate = false`, ustaw `matrixWorldNeedsUpdate = true`.
- `InstanceCulling.ts` rysuje tylko egzemplarze w kadrze i **przestawia je w buforze**. Indeks w takiej siatce nie jest stały; po przepisaniu bufora wywołaj `instancesChanged`.
- `ShaderPatches.ts` skraca liczenie świateł i cieni oraz sortuje bryły od najbliższych.
- `PostPipeline.ts` to własny potok obrazu: scena, RT, bloom, mapowanie tonów, FSR.

Trójkąty na klatkę przed ostatnią optymalizacją i po niej: dolina 2,64 → 1,43 mln, stolica 3,88 → 1,75 mln. FPS nie był mierzony.

## Czego nie sprawdzono

- po przebudowie kopalni: FPS na zwykłym komputerze (wszystkie chodniki automat przeszedł pieszo w obie strony, sprawdził też dojście na dno każdej groty i jazdę wagonikiem na odcinkach),
- sklepy na wzgórzach i zabawy PRL: gra ręką człowieka i dotykiem na telefonie (automat wygrał wyścig kapsli klawiaturą, rozegrał flippera, zebrał gumę i butelki; trasy wszystkich czterech przewozów przejechał bez ruchu ulicznego z zapasem ok. 20 % czasu),
- garby 0,4–0,5 m: serpentyna (−242, −2709), warzelnia (13381, −10905 i 13784, −10733), Solny Dół (−8121, −5680),
- test płynności, gra w pionie i zabawy we wsiach na prawdziwym telefonie; finał przechodził automat, nie człowiek,
- po dodaniu wyżyn i wzgórz: jazda autem po Puszczy Solnej i polach (automat dojechał ze wsi do Szybu-7, centrum, warsztatu, na lotnisko, do kurortu i Obiektu 04), wszystkie zlecenia i sklepy na tarasach, FPS na zwykłym komputerze,
- w miasteczku nad morzem: FPS na zwykłym komputerze, jazda wszystkimi ulicami po kolei (jezdnie sprawdził test kolizji: zawadzają tylko auta przy krawężnikach),
- po nocy 23/24 grudnia: przejście fabuł ręcznie, krok po kroku (automat 24 grudnia przeszedł wszystkie trzy według karty CEL, z teleportacją między celami), walka w trybie fabularnym ręcznie (automat pokonał łomem sześciu zwykłych wrogów i obu bossów, zginął i obudził się w osadzie), FPS na zwykłym komputerze (testy szły na programowym rasteryzatorze),
- obracana minimapa (wszystkie 10 pojazdów automat rozpędził, zahamował i skręcił nimi na pasie lotniska),
- wersja na Androida na prawdziwym telefonie: płynność, zużycie pamięci (gra zajmuje ok. 550 MB), dźwięk, wycięcia w ekranie,
- `.exe` na Windowsie z prawdziwą kartą graficzną (GitHub Actions sprawdza tylko start do ekranu tytułowego),
- wcześniej: pościg wrogów, śmierć w trybie fabularnym, pad, dźwięki, HDR, kolej linowa, wejście szlakiem na szczyt 2000 m.

## Pomysły na dalszą pracę

- jazda i teleportacja: po planszy najgorsza klatka symulacji 20–51 ms, mediana 7–15 ms (trzy testy naraz, profiler włączony); pilnuje tego `arrival.ts`: nowy budowniczy świata ma być generatorem i pytać `sliceEnd`/`rushNow`, a nie budować wszystkiego w jednej klatce,
- po przeniesieniu daleko świat powstaje pod planszą (`.sz-veil`), ok. 0,3–2 s; najdłużej miasteczko nad morzem przy pierwszej wizycie,
- domy we wsiach mają stały zestaw zapalonych okien; w finale mogłyby zapalać się po kolei.

## Dokumenty robocze

`briefy/` to zadania dla agentów, a `raporty/` ich wyniki. Opisują stan z chwili powstania, więc szczegóły mogły się zmienić. Ścieżki `~/.local/temporary/…` wskazują pliki robocze spoza repo.
