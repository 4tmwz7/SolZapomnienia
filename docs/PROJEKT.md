# Stan projektu i zasady

Stan na 23 grudnia 2026.

## Na co uważać w kodzie

- **Cykliczne importy** (Terrain, CapitalWorldBuilder, SceneBuilder, landTrees, GameStore, data/jobs). Nie licz niczego z importowanych danych na poziomie modułu. Taki błąd ujawnia się czasem dopiero w wersji produkcyjnej, jako pusty ekran, więc przed wydaniem zawsze uruchom gotowe `dist/`.
- **Zapis wczytuje się w `bootstrap()`** (`gameStore.load()`), nie w konstruktorze. Wcześniej czytał go konstruktor singletona, `sanitizeSave` trafiał na niezaładowane jeszcze dane, wyjątek ginął w `catch` i „Kontynuuj” zaczynało od zera.
- **Zapis gry:** każde nowe trwałe pole dodaj w `GameStore` do `cloneSave` i `sanitizeSave`.
- **Ulice Solnogrodu:** jedynym źródłem jest `src/data/cityStreets.ts`; budynki, ruch i mapa z niego korzystają.
- **Liczba świateł w scenie jest stała.** Ukrycie lampy zmienia ich liczbę i wymusza przebudowę shaderów (przycięcie). Zmieniaj jasność, nie widoczność.

## Telefon i paczki

- `src/mobile/` działa, gdy urządzenie ma tylko dotyk albo adres ma `?mobile=1` (`IS_MOBILE`). `TouchUi.ts` to cały HUD telefonu, `mobile.css` układ i wygląd okien; nic z tego nie rusza wersji komputerowej.
- Przyciski dotykowe wysyłają zwykłe klawisze (`tapKey`), a gałka i pedały piszą do `engine.touch`.
- Teksty o klawiszach podmienia `touchText.ts`. Nowy napis w stylu „wciśnij [E]” zadziała sam; sterowanie opisane słowami („W/S gaz”) trzeba tam dopisać.
- `desktop/` i `android/` pakują gotowe `dist/`, więc najpierw `npm run build`.

## Wydajność

- `SceneMatrices.ts` przelicza macierze tylko widocznych i poruszonych obiektów. Gdy ręcznie zmieniasz `object.matrix` przy `matrixAutoUpdate = false`, ustaw `matrixWorldNeedsUpdate = true`.
- `InstanceCulling.ts` rysuje tylko egzemplarze w kadrze i **przestawia je w buforze**. Indeks w takiej siatce nie jest stały; po przepisaniu bufora wywołaj `instancesChanged`.
- `ShaderPatches.ts` skraca liczenie świateł i cieni oraz sortuje bryły od najbliższych.
- `PostPipeline.ts` to własny potok obrazu: scena, RT, bloom, mapowanie tonów, FSR.

Trójkąty na klatkę przed ostatnią optymalizacją i po niej: dolina 2,64 → 1,43 mln, stolica 3,88 → 1,75 mln. FPS nie był mierzony.

## Czego nie sprawdzono

- wersja na Androida na prawdziwym telefonie: płynność, zużycie pamięci (gra zajmuje ok. 550 MB), dźwięk, wycięcia w ekranie,
- `.exe` na Windowsie z prawdziwą kartą graficzną (GitHub Actions sprawdza tylko start do ekranu tytułowego),
- po ostatniej optymalizacji: walka, lot samolotem, kurort, dłuższa jazda autem,
- wcześniej: pościg wrogów, śmierć w trybie fabularnym, pad, dźwięki, HDR, kolej linowa, wejście szlakiem na szczyt 2000 m.

## Pomysły na dalszą pracę

- mniej osobnych wywołań rysowania w dolinie (ok. 1170 na klatkę, w stolicy ok. 240),
- wsie poza miastem stoją wzdłuż prostych dróg,
- niektóre aleje są nocą za ciemne,
- ładniejsze modele przeciwników.

## Dokumenty robocze

`briefy/` to zadania dla agentów, a `raporty/` ich wyniki. Opisują stan z chwili powstania, więc szczegóły mogły się zmienić. Ścieżki `~/.local/temporary/…` wskazują pliki robocze spoza repo.
