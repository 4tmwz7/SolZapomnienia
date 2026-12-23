# Stan projektu i zasady

Stan na 23 grudnia 2026.

## Na co uważać w kodzie

- **Cykliczne importy** (Terrain, CapitalWorldBuilder, SceneBuilder, landTrees, GameStore, data/jobs). Nie licz niczego z importowanych danych na poziomie modułu. Taki błąd ujawnia się czasem dopiero w wersji produkcyjnej, jako pusty ekran, więc przed wydaniem zawsze uruchom gotowe `dist/`.
- **Zapis gry:** każde nowe trwałe pole dodaj w `GameStore` do `cloneSave` i `sanitizeSave`.
- **Ulice Solnogrodu:** jedynym źródłem jest `src/data/cityStreets.ts`; budynki, ruch i mapa z niego korzystają.
- **Rzeźba terenu:** wyżyny, wzgórza i doliny rzek liczy `src/engine/uplands.ts` (`uplandAt` dla województwa, `cityY` dla gruntu Solnogrodu). W mieście nie ma jednej wysokości: wszystko, co stawiasz, bierze `cityY(x, z)` albo `getTerrainHeight`. Miejsca, które muszą być równe (place, zakłady, wsie), dostają w tym pliku płaski taras. Dolina Przypławia, autostrada, lotnisko i masyw są z tej rzeźby wyłączone.
- **Skarpy, wąwozy i grunt:** kształt daje `bluffAt` i `ravineAt` (uplands.ts), a trawę, glinę i skałę maluje w pikselu `patchFields` (landTerrain.ts) według stromizny. Atrybut `aField`: x pole, y naturalny grunt, z dno wąwozu (−1 w lesie). Głazy i zarośla na skarpach stawia LandscapeBuilder.
- **Liczba świateł w scenie jest stała.** Ukrycie lampy zmienia ich liczbę i wymusza przebudowę shaderów (przycięcie). Zmieniaj jasność, nie widoczność.

## Wydajność

- `SceneMatrices.ts` przelicza macierze tylko widocznych i poruszonych obiektów. Gdy ręcznie zmieniasz `object.matrix` przy `matrixAutoUpdate = false`, ustaw `matrixWorldNeedsUpdate = true`.
- `InstanceCulling.ts` rysuje tylko egzemplarze w kadrze i **przestawia je w buforze**. Indeks w takiej siatce nie jest stały; po przepisaniu bufora wywołaj `instancesChanged`.
- `ShaderPatches.ts` skraca liczenie świateł i cieni oraz sortuje bryły od najbliższych.
- `PostPipeline.ts` to własny potok obrazu: scena, RT, bloom, mapowanie tonów, FSR.

Trójkąty na klatkę przed ostatnią optymalizacją i po niej: dolina 2,64 → 1,43 mln, stolica 3,88 → 1,75 mln. FPS nie był mierzony.

## Czego nie sprawdzono

- po ostatniej optymalizacji: walka, lot samolotem, kurort, dłuższa jazda autem,
- po dodaniu wyżyn i wzgórz: dłuższa jazda autem (krótkie podjazdy działają), lot i lądowanie awionetką, wszystkie zlecenia i sklepy na tarasach, FPS na zwykłym komputerze,
- wcześniej: pościg wrogów, śmierć w trybie fabularnym, pad, dźwięki, HDR, kolej linowa, wejście szlakiem na szczyt 2000 m.

## Pomysły na dalszą pracę

- mniej osobnych wywołań rysowania w dolinie (ok. 1170 na klatkę, w stolicy ok. 240),
- wsie poza miastem stoją wzdłuż prostych dróg,
- niektóre aleje są nocą za ciemne,
- ładniejsze modele przeciwników.

## Dokumenty robocze

`briefy/` to zadania dla agentów, a `raporty/` ich wyniki. Opisują stan z chwili powstania, więc szczegóły mogły się zmienić. Ścieżki `~/.local/temporary/…` wskazują pliki robocze spoza repo.
