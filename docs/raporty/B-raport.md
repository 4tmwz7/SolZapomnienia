# Zadanie B: raport

Zrobione: prowadzenie do celu, samouczek, karta pomocy, preset „Najlepsza grafika + FSR”.
`tsc --noEmit` i `vite build` (do dist-b) przechodzą. `dist/` nie ruszałem, więc trzeba go przebudować, jeśli gra jest z niego uruchamiana.

## Zmiany (ścieżki od ~/Projekty/SolZapomnienia/src)
- data/objectives.ts:157 (nowy): `getCurrentObjective`, jeden krok naraz, także z dojściem przez drzwi wnętrz i dopiskiem o wodzie na prostej lub dalekim celu.
- ui/ObjectiveGuide.ts (nowy): znacznik na ekranie, odległość i strzałka w karcie, linia w świecie, toast „Nowy cel”.
- ui/TutorialController.ts (nowy): 8 kroków i jednorazowe podpowiedzi. Pomijanie: Backspace lub przycisk.
- ui/HelpCard.ts (nowy): karta [F1].
- ui/HudController.ts:360, 1708, 1770, 2129: blok CEL zamiast TROP, przycisk „Pomoc”. W menu tytułowym „Pomoc” zastąpiła „Sterowanie” z ręcznie pisaną listą klawiszy.
- ui/ExtrasController.ts:102, 1409, 1487: jedna stała presetów (`best_fsr` pierwszy), `fsr_quality` na liście, grupa „Pomoc i samouczek”.
- ui/RadmorWalkieController.ts:883: K4 bierze ten sam cel.
- main.ts:90, 265, 1145, 1213: podpięcie.
- types/game.ts, data/combat.ts, systems/GameStore.ts:378, 1324: ustawienie `objectiveGuide`.
- data/narrative.ts: usunięta nieużywana `getObjectiveHint`.
- styles/main.css:6048: style.

## Symulacja celów (bsim/sim.ts)
Od nowej gry do Monolitu przechodzi (śluzy 1, 2, 3). 2000 przebiegów z losowo zebranymi tropami i teleportami: 2000/2000, bez kroku bez wyjścia i bez celu niedostępnego przy danym poziomie wody. Dojście pieszo sprawdzone na siatce 4 m terenu, bez kolizji obiektów.

## Zrzuty (b-shots/)
00–01 tytuł i pomoc; 02–07, 11–16, 39 samouczek; 08–10, 31–33 znacznik; 17, 38 auto; 18–20 presety i ustawienia; 21 pomoc; 30 toast; 34–36 podpowiedzi; 37 prowadzenie wyłączone (przy śluzie).

## Nie zweryfikowano
- Podpowiedzi: łódź, wróg, głęboka woda (kod jest, nie wywołałem ich w grze).
- Pad (etykiety, B zamyka pomoc). Wszystkie przyciski pada są zajęte, więc samouczek z pada pomija się przez Start → Opcje.
- Radmor K4 w przeglądarce, powrót przez „Kontynuuj” w trakcie samouczka, NG+, ukrycie znacznika podczas przejazdu PKS/metrem i w trybie foto z poza kadrem.
- Faktyczne przejście całej fabuły w grze (tylko symulacja), działanie FSR Jakość w obrazie (robi to silnik).

## Dodatek: HDR w ustawieniach
- ui/ExtrasController.ts: lista „HDR” (Wyłączony / Auto / Zawsze włączony), „Szczytowa jasność HDR” (400/600/800/1000), linia stanu z `engine.hdrStatus` (odświeżana na bieżąco), przycisk „Pełny ekran” / „Wyjdź z pełnego ekranu”. Domyślne `hdr: 'auto'`, 600 nitów.
- main.ts: callback `getHdrStatus`.
- Preset `best_fsr`: `hdr: 'auto'`, badge „RT + FSR + HDR”; podświetlenie presetu uwzględnia HDR. Pozostałe presety nie ruszają HDR.
- Poza komunikatami z briefu dodałem „HDR wyłączony” i „HDR nie jest jeszcze aktywny”.
- Sprawdzone w chrome-headless-shell: komunikaty „nie zgłasza ekranu HDR”, „nie obsługuje HDR” (po wybraniu Zawsze włączony) i „wyłączony”, zapis ustawień, wejście i wyjście z pełnego ekranu. Zrzuty b-shots/40-hdr, 41-preset-hdr.
- Nie zweryfikowano: „HDR działa” i komunikatu o post-processingu (to środowisko nie obsługuje HDR, więc ma on tu pierwszeństwo); prawdziwego ekranu HDR.
