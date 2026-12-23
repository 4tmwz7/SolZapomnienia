# Wnętrza stolicy (Historia III) — raport

## Co zrobione
Nowy plik `src/engine/CapitalInteriors.ts`: pięć wnętrz zbudowanych od nowa.
- **Ratusz:** hol ze schodami na piętro, portiernia z portierem i radiem, petenci na ławkach, gabinet burmistrza za pilastrami (biurko, mandarynki, plan miasta, chleb z solą), łazienka z trzema odkręconymi kranami, taras z wieczornym miastem, sztaby KOWAL (zielony) i RADECKI (bordowy) obok siebie.
- **Mozaika:** mozaika PRL na całej północnej ścianie, bar z ekspresem i gablotą ciast, pani Lodzia, stoliki z lastryko i goście, szafa grająca z kręcącą się płytą, duże okna z jadącym tramwajem i przechodniami.
- **Redakcja:** biurka z maszynami i piszącymi, dalekopis z przesuwającą się taśmą, kulki papieru, makieta gazety, kaszty zecerskie, pieczątka „NIE DO DRUKU”, ciemnia za kotarą z odbitkami na sznurku.
- **Podsłuchownia:** rzędy magnetofonów z kręcącymi się szpulami, konsola ze wskazówkami, słuchawki, mapa z migającymi lampkami, 12 zegarów, zaklejone okienka, herbata w koszyczku.
- **Warsztat:** prawdziwy kanał, podnośnik z Fiatem 125p, regały z częściami, opony, kompresor, silnik na stojaku i żuraw, długie czarne coś pod plandeką, kantorek za kocem, kącik z kawą, kalendarz „Tatry 1987”.

Sól jest w każdym (solniczka, wykwit na ścianie, chleb z solą).

## Zmiany we wspólnych plikach
- `InteriorBuilder.ts`: rozgałęzienie w `buildInteriorScene`, `export` przy używanych helperach, pole `lantern?` w `InteriorSceneHandle`.
- `Engine.ts`: jedna linia — latarnia gracza mnożona przez `rt.handle.lantern ?? 1` (w pięciu nowych wnętrzach 0,45; w pozostałych bez zmian).
- Pozycje NPC, tropów, wejść i wyjść: **bez zmian**. Identyfikatory bez zmian. world.ts i capitalStory.ts nieruszone.

## Prześwietlenie koło Heleny
W starym ratuszu (motyw `town_hall`) przy x≈±4,6 stała przeszklona ścianka, tuż obok Heleny (x=5). Latarnia gracza z kilkudziesięciu cm dawała na gładkiej szybie (roughness 0,08) biały odblask na pół ekranu; po ukryciu szyb w teście zniknął. Nowy ratusz nie ma tam szkła.
Ten sam `town_hall` może mieć ten problem w innych miejscach gry (Urząd w Nowym Brzegu) — nie ruszałem.

## Współpraca z „Renowacją”
W trakcie pracy agent zarobków przeniósł stanowisko na (−2,6; 5,8), stół na (−2,6; 4,9), auto na (−6,4; 5,7) i dekoruje teraz `handle.group`. Dostosowałem warsztat do tych pozycji. `userData.live` ustawiam tylko na swoich bryłach, więc jego rekwizyty nadal wchodzą w siatkę kolizji. Dodatkowo blokuję miejsce auta, gdy w `jobs-bay` pojawi się grupa z autem. Jeśli pozycje znów się zmienią, trzeba poprawić `bayBox` w `buildWorkshop`.

## Jak sprawdzone
- `tsc --noEmit`: 0 błędów.
- Zrzuty każdego wnętrza z co najmniej 3 miejsc, obejrzane i poprawione (`wnetrza/shots/`).
- Dostępność (siatka kolizji, BFS od wejścia): wszystkie NPC, tropy, punkty więzi, zlecenia i wyjścia osiągalne.
- `activeTarget` przy 16 punktach pokazuje właściwy cel. W Trybie Eksploracji tropy są z góry „zebrane”, więc do testu wyczyściłem te zbiory w pamięci.
- [E] na drzwiach wyprowadza z każdego z 5 wnętrz.
- Odświeżenie na zwykłym zapisie (Historia III): powrót do tego samego wnętrza, 5/5.

## Czego NIE sprawdzono
- Treści dialogów po [E] na NPC — sprawdziłem cel interakcji, automatyczny test okna dialogu był zbyt słaby, by go liczyć. Zbierania tropów [E] też nie klikałem do końca.
- Chodzenia klawiszami; dostępność liczyłem z siatki kolizji, a gracza ustawiałem z konsoli.
- Auta renowacji na stanowisku: nie udało się go wywołać z konsoli. Kolizję sprawdziłem atrapą grupy.
- Pełnego dnia i nocy, ustawień niskiej jakości, HDR, widoku z trzeciej osoby, pada.
- Zużycia wydajności (bez pomiarów, zgodnie z zasadami). Świateł punktowych jest 6–8 na pokój, żadne nie rzuca cienia; statyczne bryły są scalone, ale każda postać w tle to osobne wywołanie.

## Drobiazgi do wiedzy
- Z bardzo bliska (ok. 1 m) postacie w świetle latarni nadal są mocno rozjaśnione (np. Maja w czerwonym płaszczu).
- Animacje (ludzie, szpule, para) liczą się zawsze, gdy jesteś w danym wnętrzu.

## Dane dla mapy
Brak nowych punktów na mapie.
