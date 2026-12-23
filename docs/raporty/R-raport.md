# Raport R: pathfinding pieszych i aut NPC

## Co zrobione i gdzie (`src/engine/`)

**Nowe pliki (moje):**
- `RoadGraph.ts`: graf dróg bez THREE (ulice z `cityStreets`, obwodnica, łączniki, droga nadmorska i lotniskowa, szosy z `WILD_ROADS`, `MASSIF_ROADS`), ronda jednokierunkowe, A* z limitem pracy na klatkę. Budowany raz, przy pierwszym użyciu.
- `TrafficSim.ts`: auta z celem i trasą, jazda prawym pasem, zwalnianie przed łukami, odstęp (IDM), pierwszeństwo na skrzyżowaniach i rondach, omijanie stojącej przeszkody, cofanie przy zakleszczeniu, hamowanie przed pieszym i graczem, przystanki autobusowe, klakson.
- `PedSim.ts`: chodniki z tych samych ulic, przejścia z rozglądaniem, cele (przystanki, sklepy, ławki), mijanie się, odskok przed autem gracza.
- `LocalSteer.ts`: małe lokalne omijanie przeszkód (siatka 0,7 m).

**Zmienione:**
- `WorldLife.ts`: stary ruch po kratce usunięty, podpięte nowe symulacje, kierunkowskazy i światła stop (InstancedMesh), przechodnie omijają gracza i płynnie skręcają.
- `WorldLifeSites.ts`: sceny przy prawdziwych ulicach, nic nie stoi na jezdni ani na tarczy ronda.
- `Engine.ts` (punktowo): wrogowie w pościgu używają `LocalSteer` zamiast iść prosto i patrzą w kierunku ruchu.

`AmbientLife.ts` bez zmian: mieszkańcy doliny już omijają gracza i pojazdy, płynniejszych skrętów im nie dodałem.

Kopie oryginałów: `~/.local/temporary/sol-kolizje/ruch/przed/`.

## Sprawdzenie

`npx tsc --noEmit`: 0 błędów.

**Test w node** (`ruch/run.sh`):
- Graf: 1375 węzłów, 2215 odcinków, ok. 80–150 ms. 500 z 500 losowych tras znalezionych.
- Punkty tras wewnątrz brył: 39 z 779 909, wszystkie na `w_zdrojowa` i `w_podgorze` przy skraju miasta. Na ulicach miejskich 0.
- Ruch, 10 min w 5 miejscach: 0 nakładań, 0 usuniętych aut, najdłuższy postój 19 s (rondo zachodnie).
- Poza jezdnią: 13 próbek z 35 941 na rondzie zachodnim i 1 z 35 935 na północnym.
- Zaparkowane auto gracza zostało ominięte na ulicy, alei i uliczce.
- Piesi, 3 min: 0 próbek w budynku. Trasy piesze: 338 udanych, 8 bez drogi (500 prób).
- `LocalSteer`: przejście obok ściany i wyjście z pułapki U, po ok. 4 s.

**W grze** (tryb Eksploracji, zrzuty obejrzane): centrum, rondo, szosa, dolina. Po zrzutach poprawiłem pieszych chodzących po asfalcie ronda i za duże światła stop.

Na ostatnim zrzucie szosy auto jechało przy samej krawędzi. Zmniejszyłem odsunięcie od osi z 2,4 do 1,8 m. Po tej zmianie przeszły `tsc` i test w node, ale **nie robiłem nowego zrzutu**.

## Czego nie sprawdziłem w grze
- Pościgu wrogów.
- Zachowania na przystankach, klaksonu, parasoli w deszczu, świateł nocą, odskoku pieszych przed autem gracza.
- Pierwszeństwa z prawej i drogi głównej: tylko pośrednio, przez symulację.
- Wydajności (FPS nie mierzyłem, zgodnie z zasadami).

## Znane braki
- Graf ma 3 składowe. `w_jeziorna` dzieli od reszty 260 m luki w danych (ok. 2470–2730, -10500). `w_zarzecka` (12670, -9000) łączy z resztą tylko polna droga.
- Sieć chodników ma 35 składowych, w głównej jest 4452 z 4504 węzłów.
- Długie klatki ok. 1,1 s w mieście: profil wskazywał na `buildFar`/`planBlock` w `CityArchitecture` (agent miasta), nie na symulacje. Maszyna testowa miała mało pamięci.
- Pierwsze użycie ruchu buduje graf jednorazowo (szacunkowo 0,3–0,5 s).

## Dane dla mapy
Nic nowego nie trzeba nanosić. W razie potrzeby graf jest dostępny przez `roadSources()` i `RoadGraph.edges`.
