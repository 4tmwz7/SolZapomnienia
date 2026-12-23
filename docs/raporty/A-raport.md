# Zadanie A: kolizje — raport (stan plików z ok. 17:45)

Punkty 1–6 przechodzą (5 z zastrzeżeniem o kierunkach). Punkt 7 niepełny: `npm run build` nie uruchomiony (polecenie koordynatora), `tsc --noEmit` przechodzi.

## Zmiany
- `src/engine/Collision.ts` (nowy, ok. 1000 linii): `CollisionWorld` :119, `ShapeGenerator` :407, `addSceneShapes` (wnętrza) :805, `detourLoop` (objazdy tras) :960.
- `src/engine/SceneBuilder.ts`: kształty z geometrii przez `StaticBaker.collide` :901 i :2562–2590, `prune` :10506.
- `src/engine/Engine.ts`: pieszy `pushDynamic`/`walkTo`/`syncActors` :5031–5109, łódź `collideBoat` :5547, bezpieczne ustawianie :6089, wnętrza :6685, separacja wrogów :7322, pociski :7572, auto gracza `carCircles`/`carBlocked`/`driveStep` :8265–8295, drezyna `trackBlocked` :8555.
- `src/engine/AmbientLife.ts`: `addStatic`/`clearRoutes` :1575/:1589, `resolveDynamic` :1657, `gapAhead`/`driveVehicle` :1741/:1787, uskok i czekanie przechodniów `inWay`/`shoo`/`walkStep`/`tryWalk` :1840–1985.
- `src/engine/InteriorBuilder.ts`: `userData.pieces` :7891, `userData.live` dla pociągu :11258.
- Poza `src/engine`: `AudioEngine.ts` (`playCollision` :3859, `volume` w `playHorn` :3825), `data/narrative.ts` (pozycja aptekarki Stanisławy).

## Wyniki
1. Osiągalność na zewnątrz (303 punkty), przed → po: woda 0: 303 → 303; 1: 287 → 287; 2: 242 → 242; 3: 178 → 178. Utracone 0.
2. Wnętrza (18): 139/139 celów przed i po, utracone 0.
3. Trasy a twarde kształty: pojazdy 0, przechodnie 0 (po pierwszym włączeniu kolizji było 343 i 81).
4. 10 min ruchu: zachodzenie gracz–auto 0 klatek, gracz–człowiek 0, auto gracza–ruch 0. Przejazdy auta przez auto: 28. Najdłuższy postój auta 56,6 s, przechodnia 15 s. Trąbień 43. Przechodzień w obrysie auta z ruchu: 10 próbek (próbkowanie co 1 s).
5. Studnia: 13 z 16 kierunków (3 punkty startu leżą przy domu obok, już w kolizji), wejście 0 m. 200 losowych kształtów, 2899 podejść: wejść 0, najgłębiej 7 cm.
6. Koszt: generator 192–300 ms w spokojnym przebiegu (do 420 ms przy 4 próbach naraz), objazdy tras ok. 95–200 ms, razem ze światem i ruchem (mediana z 7) 3867 → 4139 ms. Kształtów 30 563 (grunt 26 633, woda 15 079, miękkie 1329, koła 19 562). `resolveCircle` 0,5 µs.
7. `tsc --noEmit` bez błędów. `npm run build` nie uruchomiony.

## Dodatkowe próby w prawdziwym silniku (headless)
- Auto gracza 16 m/s: 53 najazdy na przechodniów, 0 przejechanych; 300 najazdów na ściany, 0 wejść głębiej niż 0,2 m; wzdłuż ściany nie staje.
- Łódź: 100 najazdów, 0 wejść. Drezyna staje przed przeszkodą. Ustawienie na studni, domu i ratuszu przenosi w wolne miejsce.
- Próby dymne (pieszo+taxi, łódź+drezyna, 18 wnętrz w 2 grupach, po 1 prawdziwej klatce na etap): 0 wyjątków JS.

## Nysa MO przy starcie
Przyczyna: trasa przechodziła ok. 2 m od punktu startu, więc auto stało przed graczem, dopóki ten nie odszedł. Nawrót przesunięty (`[-3, -327]`); najbliższy pas ma teraz 5,35 m zapasu ponad promień hamowania.
- Po zejściu gracza z pasa auto rusza po 0,3 s.
- Puste auto gracza zostawione na pasie nie blokuje ruchu: po 4 s postoju auto przez nie przejeżdża (przed tą poprawką ruch czekał za nim bez końca).
- Gdy gracz pieszo lub w aucie nadal stoi na pasie, auto czeka i trąbi bez limitu czasu (inaczej by w niego wjechało).

## Przesunięte w świecie
- Studnia (-5,6; -315,5) → (-3,8; -312,2).
- Latarnie: (-9; -302,5) → (-8,6; -305); (243; -264,5) → (241; -256,8); (255; -265,6) → (255,5; -260,4); (232,5; -262,5) → (226,8; -250).
- Stragany: (245,2; -260,4) → (244,6; -255,4); (255,8; -263,2) → (256,6; -255,2).
- Dom (206; -268) → (206; -261). Ratusz cofnięty o 1 m na północ. Szyld „Nowy Brzeg” z z=-277 na -280. Tablica przy posterunku +1 m w z (punkt interakcji bez zmian).
- Aptekarka Stanisława: z -265 → -258,6.
- Parkujące: (238,6; -265,5) → (224; -246,6); (-40; -293,8) → (-40; -291,6); (6; -546,2) → (4; -542,6); (-940; -837,5) → (-936; -846); (-963,5; -838,5) → (-972; -846).
- Trasy pojazdów: nowe punkty przy kinie i posterunku, przy domu w Starym Przypławiu, na nawrotach (zapora, Baza) i przy starcie. Pas 1,75 m. Dodatkowo przy starcie gry wszystkie trasy dostają automatyczne objazdy.

## Nie zweryfikowane
- Wygląd po przesunięciach (bez zrzutów), dźwięki (trąbienie, uderzenie), wrażenie z jazdy i chodzenia z klawiatury i pada.
- W konsoli headless są błędy WebGL (np. `texImage2D: width or height out of range`, rozmiar renderbuffera, walidacja shaderów). Nie sprawdzałem, czy występują na prawdziwym GPU ani czy były przed zmianami.
- `Engine.ts`, `AmbientLife.ts`, `SceneBuilder.ts` i modele były równolegle zmieniane przez inne agenty. Zmiana rozmiaru modeli potrafi przywrócić otarcia na trasach (raz już tak było: 3 trafienia, poprawione). Po zakończeniu ich prac warto puścić ponownie `test/t1.ts`.
- Przejazdy auta przez auto są widoczne i częste (28 na 10 min), głównie w wąskim Nowym Brzegu.

Skrypty testowe: `~/.local/temporary/sol-kolizje/test/` (`run.sh plik.ts`).
