# Zadanie: Tryb Eksploracji w grze „Sól Zapomnienia”

Projekt: ~/Projekty/SolZapomnienia (TypeScript + Three.js r174 + Vite, bez gita). Pracuj i pisz po polsku.
Prośba użytkownika (dosłownie): „tryb eksploracji, nie zapisuje więc nie nadpisuje on save'ów, nielimitowana kasa, przedmioty, wszystkie auta itp., brak questów i możliwość dostania się w każdą część mapy”.

## Wymagania

1. **Menu główne**: nowy przycisk „Tryb Eksploracji” (podpis np. „wszystko odblokowane · bez zapisu”) obok „Nowa Ekspedycja” i „Kontynuuj” (`ui/HudController.ts`, okolice 1899, `data-action="title-new"`). Bez intro fabularnego i bez samouczka; na wejściu jeden krótki dymek, co wolno i który klawisz otwiera panel.

2. **Zapis nietykalny – najważniejsze.** W tym trybie NIC nie może zmienić, skasować ani nadpisać postępu:
   - `systems/GameStore.ts`: `SAVE_KEY`, `saveTimer`, `flushSave`, zapis natychmiastowy, usuwanie zapisu, zapis przy zamykaniu karty i ukryciu karty, import zapisu. Zablokuj to w jednym miejscu, w samej warstwie zapisu (jedna flaga), a nie w wywołaniach.
   - Osobne klucze localStorage: `ui/RadmorWalkieController.ts` (postęp zleceń), `ui/PrlClassicsController.ts` (gazety, rekord „Wilk i Zając”), a także album Zenita, tablica i wszystko inne, co znajdziesz przez grep `localStorage|setItem|removeItem`.
   - Istniejący `store.reset()` / „Nowa Ekspedycja” kasuje lub nadpisuje zapis: tryb eksploracji nie może iść tą ścieżką bez blokady.
   - Ustawienia grafiki i dźwięku siedzą w tym samym zapisie. Tryb ma startować z aktualnymi ustawieniami gracza; ich zmiana w trybie nie musi się zapisać.
   - Po „Powrocie do menu” albo odświeżeniu strony „Kontynuuj” wczytuje prawdziwy zapis z dysku, a nie stan z eksploracji. Blokada zdejmuje się dopiero PO wczytaniu prawdziwego stanu (uważaj na opóźniony `saveTimer`).
   - Bez wcześniejszego zapisu eksploracja nie może też stworzyć nowego.

3. **Wszystko odblokowane**: pieniądze i Pył Solny bez limitu (zakupy niczego nie ubywają, w HUD-zie „∞”), wszystkie bronie i ulepszenia, amunicja, zioła i energia lampy bez limitu, wszystkie `ownedSupplies`, wszystkie pojazdy (`ownedVehicles`: maluch, fiat125p, polonez, wolga, wsk125), wszystkie umiejętności, gracz nieśmiertelny. Artefakty, echa, gazety itd. mają być dostępne do obejrzenia w Kodeksie.

4. **Bez questów**: brak celu, znacznika celu, strzałek do celu, zeznań do złożenia, wymogów fabularnych, zakończeń i przerywników. Karta HUD zamiast „CEL” pokazuje „Eksploracja”. Rozmowy z ludźmi, radio, kursy taxi, rajdy, minigry i zdarzenia świata zostają jako zabawa, ale nic nie wymuszają. Własny znacznik trasy z mapy ma działać.

5. **Dostęp do każdej części mapy**:
   - Wszystkie regiony odkryte, wszystkie przystanki szybkiej podróży aktywne niezależnie od poziomu wody, wszystkie 18 wnętrz (także metro, krypta, bunkier) otwarte bez warunków.
   - Na mapie [M] kliknięcie dowolnego miejsca pozwala się tam przenieść.
   - Poziom rzeki zmieniany swobodnie (4 poziomy) – część miejsc istnieje tylko przy niskiej wodzie.
   - Swobodny lot / przenikanie: przełącznik, W/S/A/D + góra/dół + szybciej, bez kolizji i głębokiej wody. Po wyłączeniu gracz ląduje w wolnym miejscu (`findFree` z `engine/Collision.ts`), nigdy w ścianie ani pod terenem.
   - Znajdź przez grep wszystkie pozostałe blokady (głębokość brodzenia, `minWaterLevel`, warunki drzwi, drezyny, łodzi, skarbów, flagi) i zdejmij je tylko w tym trybie.

6. **Panel Eksploracji** pod jednym wolnym klawiszem (sprawdź zajęte w `HudController`, `ExtrasController`, `main.ts`, `Engine.ts`; dopisz go do Pomocy F1 i pokaż na pasku skrótów w tym trybie): poziom wody, pora dnia, pogoda, postaw przy mnie pojazd (każdy z 5), łódź przy mnie, przenieś do regionu / wnętrza (listy), lot, przeciwnicy włącz/wyłącz. Styl istniejących paneli („szx-sheet”), Esc zamyka, wszystko po polsku, tekst nie mniejszy niż 11 px.

Zwykła gra musi działać dokładnie tak jak teraz.

## Jak to zrobić
- Nowy plik `src/ui/ExplorationController.ts` na panel i logikę, a w dużych plikach tylko małe zaczepy. Jedno źródło prawdy, np. `gameStore.exploration` (stan runtime, NIE w `SaveData`).
- Edytuj punktowo i nie formatuj plików od nowa. Teraz nikt inny nie edytuje `src/`, ale trailer może czytać te pliki, więc nie zostawiaj ich na dłużej w stanie, który się nie kompiluje.
- Nie zmieniaj wyglądu modeli, potoku obrazu ani wydajności. Żadnych pomiarów FPS/GPU.
- Nie rób `npm run build` w projekcie (dist/ i zip robi opiekun). Kopię testową buduj poza projektem. Wzór: ~/.local/temporary/sol-kolizje/fps/vite.config.mjs (dokłada `window.__e` = silnik i `window.__gs` = store); skopiuj go do ~/.local/temporary/sol-kolizje/explo/ i zmień tam `outDir`.
- Pliki tymczasowe tylko w ~/.local/temporary/sol-kolizje/explo/. Niczego nie wysyłaj do internetu. Komenda dłuższa niż ok. 1 min: podziel albo uruchom w tle.
- Okna i przeglądarki uruchamiaj wyłącznie przez ~/.claude/skills/test-workspace/bin/test-ws (instrukcja: SKILL.md w tym katalogu wyżej), pulpit z etykietą `explo`, z osobnym profilem w explo/. NIGDY nie używaj profilu przeglądarki użytkownika ani jego zapisu gry i nie ruszaj cudzych procesów (trwa montaż trailera, użytkownik może właśnie grać).

## Kryteria odbioru (sprawdź każde w działającej kopii i podaj wynik)
1. Przygotuj w testowym profilu zapis ze zwykłej gry i zapamiętaj cały localStorage. Wejdź w eksplorację, zmień wodę, kup coś, użyj Radmoru, gazety i gry LCD, zrób zdjęcie, wejdź do 3 wnętrz, odczekaj na autozapis, wróć do menu, powtórz z odświeżeniem i zamknięciem karty. localStorage musi być identyczny co do bajtu.
2. „Kontynuuj” po eksploracji przywraca prawdziwe pieniądze, poziom, pozycję i wodę.
3. Pusty profil: po eksploracji nadal nie ma zapisu i nie ma przycisku „Kontynuuj”.
4. Wszystkie 5 pojazdów da się postawić i prowadzić; do wszystkich 18 wnętrz da się wejść; przeniesienie działa do wszystkich 20 regionów.
5. Lot nad całą mapą, a lądowanie w 20 losowych miejscach: 0 razy w bryle i 0 razy pod terenem.
6. Zwykła „Nowa Ekspedycja” nadal ma cel, samouczek, ograniczone pieniądze i zapisuje się.
7. `npx tsc --noEmit`: 0 błędów.

Raport: ~/.local/temporary/sol-kolizje/E-raport.md – co zmienione (plik:linia), wynik każdego kryterium, co niesprawdzone, zrzuty z menu i panelu. Na koniec zamknij swój pulpit testowy i serwery.
