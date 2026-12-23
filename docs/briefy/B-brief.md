# Zadanie B: prowadzenie gracza, samouczek i preset „Najlepsza grafika + FSR”

Repo: ~/Projekty/SolZapomnienia (bez gita; kopia sprzed zmian: ~/.local/temporary/sol-kolizje/src-przed).
Pliki robocze/zrzuty: WYŁĄCZNIE ~/.local/temporary/sol-kolizje/.
Równolegle inny agent zmienia src/engine/* i src/systems/AudioEngine.ts. NIE dotykaj ich. Twoje: src/ui/*, src/main.ts, src/data/*, src/systems/GameStore.ts, src/types/game.ts, src/styles/main.css. Edytuj punktowo.

Opinia użytkownika po odpaleniu gry: „nie za bardzo wiem co mam robić” + „jakiś samouczek”. Obecnie po intro widać ścianę tekstu TROP z czterema celami naraz, bez wskazania kierunku i bez objaśnienia klawiszy.

## Gotowe w Engine (już dodane, użyj)
- `engine.setObjectiveMarker({x,z}|null)`: pomarańczowa linia strzałek na ziemi + słup światła; ustępuje własnemu GPS, kursom i rajdowi; nie znika sama.
- `engine.projectToScreen(x, z, lift?) → {x, y, behind}` w px CSS.
- tryb rozdzielczości `'fsr_quality'` (67% na oś → natywna) w typach, GameStore i Engine.

## 1. Cel główny: `src/data/objectives.ts`
Czysta funkcja `getCurrentObjective(snapshot): Objective` = JEDEN konkretny krok naraz:
`{ id, title (≤ 6 słów, np. „Porozmawiaj z Józefem”), detail (1 krótkie zdanie: po co i gdzie), key? ('E','J'…), target?: {x,z,label, interiorId?}, progress?: {done,total,label} }`.
Kolejność: rozmowa z Józefem → dom matki (Tomasz, kubek, echo sieni) → złożenie pierwszego zeznania w Kodeksie → następne zeznania potrzebne do najbliższej śluzy → podejście do śluzy → … → Monolit. Logika ogólna na danych (TESTIMONIES.cluePair, ARTIFACTS, ECHOES, SLUICES, INTERIORS), nie na sztywno: wybierz nierozwiązane zeznanie, którego oba tropy są dostępne przy obecnej wodzie (najpierw to z jednym już zebranym, potem najbliższe); brak tropu → prowadź do niego (przedmiot we wnętrzu: na zewnątrz celem są drzwi wnętrza „Wejdź do: Dom matki”, w środku sam przedmiot; w innym wnętrzu: „Wyjdź na zewnątrz” do wyjścia); oba zebrane → „Połącz tropy w Kodeksie [J]” z nazwami tropów; dość zeznań → śluza. Uwzględnij dostępność łodzią/pieszo w opisie, jeśli cel jest za wodą (łódź Józefa stoi przy (22,−264)). Sprawdź skryptem (esbuild + node), że symulowana gra krok po kroku według tych celów dochodzi od nowej gry do Monolitu, bez kroku bez wyjścia i bez celu niedostępnego przy danym poziomie wody.
Radmor K4 (`computeContextualHint`) ma korzystać z tego samego źródła na pierwszym miejscu, żeby podpowiedzi się nie rozjeżdżały.

## 2. HUD
- Karta po lewej: zamiast akapitu TROP zwięzły blok **CEL**: tytuł, jedno zdanie, odległość na żywo („120 m”) ze strzałką kierunku względem kamery, postęp („Zeznania 1/2”). Krótko: użytkownik ma to przeczytać w 2 s.
- Znacznik celu na ekranie (mały, mosiężno-papierowy, w stylu HUD-a, z dystansem), przyklejający się do krawędzi, gdy cel jest poza kadrem; chowany w nakładkach, scenkach, trybie foto, bliżej niż 6 m. Bez zasłaniania celownika/monitów. Aktualizacja w onTick przez transform, bez przebudowy DOM co klatkę.
- Po zmianie celu krótki toast „Nowy cel”. Bez spamu przy wczytaniu.
- Ustawienie „Prowadzenie do celu (linia i znacznik)” w [O], domyślnie włączone (`objectiveGuide?: boolean` w GameSettings + sanitizacja + porównanie w updateSettings).

## 3. Samouczek: `src/ui/TutorialController.ts`
- Startuje po intro przy nowej grze (nie w NG+, nie przy „Kontynuuj”, jeśli ukończony/pominięty; flaga przez `gameStore.setFlag`). Mała karta u dołu na środku, ponad monitem interakcji (niczego nie zasłania; gra działa dalej), jedno zadanie naraz, zaliczane faktycznym działaniem gracza i odhaczane animacją:
  1. ruch WASD (przejdź kilka metrów), 2. kamera (mysz z wciśniętym przyciskiem / strzałki; sprawdź w Engine, jak naprawdę działa), 3. bieg Shift, 4. sonar Spacja (co pokazuje), 5. dojdź do celu za linią i porozmawiaj [E], 6. otwórz Kodeks [J] (do czego służy: łączysz dwa tropy w zeznanie, zeznania otwierają śluzy, opada woda, odsłania się nowa część doliny), 7. mapa [M] i szybka podróż/GPS, 8. pojazd: gdzie stoi auto (18,−304) i że wsiada się [E] (można pominąć ten krok).
- „Pomiń samouczek” (przycisk + klawisz, który nie koliduje – sprawdź zajęte), przy podłączonym padzie etykiety pada. Powtórka z [O].
- Jednorazowe podpowiedzi kontekstowe przy pierwszym: wejściu do wnętrza, wsiadaniu do łodzi, spotkaniu wroga (atak, unik, leczenie), głębokiej wodzie, gotowej śluzie, zebraniu obu tropów do zeznania. Każda raz na zapis.
- Karta pomocy [F1] (przeglądarkowa pomoc: preventDefault) + przycisk „Pomoc” w pasku skrótów i w menu tytułowym/ustawieniach: „O co chodzi w grze” w 4 krótkich punktach + ściąga klawiszy pogrupowana. Zweryfikuj KAŻDY klawisz w kodzie (Engine, HudController, ExtrasController, main), niczego nie zgaduj. Uwaga na podwójne znaczenia (H, E, Spacja w aucie).
- Styl: papier/mosiądz/IBM Plex Mono jak reszta HUD-a; polskie teksty naturalne, konkretne, bez lania wody. Czytelne kontrasty, minimum 13 px.

## 4. Preset
W ExtrasController presety są zdublowane (karty i `applyGraphicsPreset`): scal w jedną stałą. Dodaj jako PIERWSZY: id `best_fsr`, „Najlepsza grafika + FSR”, badge „MAX + FSR”: fpsLimit 60, resolutionMode 'fsr_quality', rayTracing 'high', shadowQuality 'high', postProcessing/bloom/ziarno/winieta true, fsrSharpness 0.6, crowdDensity 'high'; opis: najwyższe RT i cienie, render 67% → pełna rozdzielczość przez FSR. Dodaj też opcję `fsr_quality` („FSR Jakość 67% → natywna”) do listy rozdzielczości. Siatka kart ma wyglądać dobrze z 5 pozycjami.

## Weryfikacja
`npx tsc --noEmit` i `npx vite build --outDir ~/.local/temporary/sol-kolizje/dist-b` (nie nadpisuj dist/). Zrzuty przez chrome-headless-shell z ~/.cache/ms-playwright (CDP, bez okna, flagi `--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist`), 2000×1250: start samouczka, każdy krok, znacznik celu w kadrze i przy krawędzi, karta pomocy, presety. Obejrzyj je i popraw nachodzenie elementów. Jeśli błąd dotyczy src/engine/*, to prawdopodobnie trwająca praca drugiego agenta: poczekaj i ponów. Każde polecenie z `timeout`.

Raport końcowy (krótko): co zmienione (plik:linia), wynik symulacji celów, ścieżki zrzutów, czego nie zweryfikowano.
