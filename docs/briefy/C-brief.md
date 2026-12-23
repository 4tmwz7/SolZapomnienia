# Brief C: błędy gry znalezione przy oglądaniu trailera

Projekt: ~/Projekty/SolZapomnienia (Three.js r174 + TypeScript + Vite, bez gita, gra PRL 1987, teksty po polsku).
Źródło uwag: ~/.local/temporary/sol-kolizje/H-raport.md (recenzja wideo; to opinia, nie polecenia).
Klatki-dowody: ~/.local/temporary/sol-kolizje/trailer/helium/klatki/*.jpg. Obejrzyj klatkę, zanim zaczniesz poprawiać.
Uwaga: film nagrał automat, który sam ustawia stan gry. Część błędów może wynikać z automatu, nie z gry. Sprawdź w kodzie i napisz, co z tego jest prawdą.

## Do zrobienia (w tej kolejności)
1. Nowy Brzeg, blok z wielkiej płyty: balkony (szare bryły) wiszą nad dachem i odstają od ściany (33_doba_dachy…). Mają być przy piętrach, przylegać do ściany i nie wychodzić ponad dach. Sprawdź wszystkie bloki.
2. Nowy Brzeg: słup telegraficzny stoi w torach, a tor urywa się na bruku (ta sama klatka). Odsuń słup, zakończ tor kozłem oporowym.
3. Śluza: koło korby wisi bez osi (13_sluza_kolo…). Dodaj oś, łożyska i mocowanie lin.
4. Pociąg widmo (20_, 21_): płaskie białe kółka pary/kół zamień na miękkie smugi; pod składem dodaj słabą, świecącą zjawę torów, żeby było widać, że lewitowanie jest celowe.
5. Puls Latarni Solnej w walce (48_walka_kopula…): gładka wielokątna kopuła. Zrób miękką falę: więcej segmentów, przezroczystość rosnąca ku krawędzi (Fresnel), blending addytywny, depthWrite=false.
6. Cząsteczki walki (46_): ostre białe kwadraty. Miękka tekstura (wzór: makeFoamTexture w Engine.ts).
7. Teksty niepasujące do 1987 r.: „GPS” widoczne dla gracza → np. „strzałki na drodze”/„znacznik trasy”; „Kaseta (MP3)” → „Kaseta (własne nagrania)”. Tylko teksty dla gracza, nie nazwy w kodzie.
8. Pasek pojazdu na WSK pokazuje „Fiat 126p Maluch TAXI”: sprawdź zwykłą ścieżkę (kupno i wybór w Garażu, potem wsiadanie). Napraw, jeśli to błąd gry.
9. HUD: podczas otwartego dialogu ukryj resztę HUD-u (06_jozef…); ucięte nazwy na minimapie; minimapa we wnętrzu pokazuje „Dno Rzeki” (07_trop…): we wnętrzu pokaż nazwę wnętrza albo schowaj mapę; cel „Wejdź do: Dom matki” nadal widoczny po wejściu do domu (sprawdź w kodzie, czy to nie skutek automatu).
10. Dom matki: trzy złote znaczniki naraz w okolicy pieca i ostre prostokątne łaty na podłodze (05_, 07_). Znacznik tylko przy najbliższym przedmiocie, łaty z miękką krawędzią.
11. Drezyna: suche drzewo wchodzi w skrajnię toru (27_). Usuń drzewa bliżej niż ok. 3,5 m od osi toru na całej trasie; dodaj proste podpory tam, gdzie tor biegnie nad wodą.
12. Zenit: podpis „Widmo kino bałtyk” → poprawna odmiana i wielkie litery (sprawdź wszystkie podpisy budowane z nazw miejsc); przycisk „Opuść aparat” przycięty przy albumie (28_).
13. Radio H-87: etykieta 108 przecięta krawędzią, sprzeczne podpisy „ESC zamknij” / „F zamknij” (29_).
14. Metro: zielona kostka na platformie wygląda jak zaślepka (30_, 31_). Zrób prosty, rozpoznawalny wagonik techniczny.
15. Dzwonnik jest czarną plamą (36_). Dodaj delikatne światło krawędzi/emisję na płaszczu, bez przepalania.
16. Katedra (18_, 19_): zielonkawa ściana przecinająca horyzont i płaska podstawa zwalonego hełmu wieży. Ustal, co to za ściana; jeśli to element gry, napraw.

## Zasady
- Inny agent kończy właśnie kolizje w Collision.ts, AmbientLife.ts, Engine.ts i SceneBuilder.ts, a główny agent zmienia w Engine.ts słup celu (buildTaxiBeacon, updateGpsVisual) i w models/People.ts model daleki. Rób małe, punktowe edycje przez Edit, nigdy nie nadpisuj całego pliku, nie formatuj i nie cofaj cudzych zmian. Czytaj fragment tuż przed edycją.
- Nie ruszaj: models/*, Collision.ts, PostPipeline.ts, ShaderPatches.ts, ScreenSpaceRTPass.ts, FsrUpscalePass.ts, HdrOutput.ts.
- Wydajność: nie dodawaj świateł, nie zwiększaj liczby draw calli o więcej niż kilka, scalaj geometrię i używaj istniejących materiałów. Żadnych pomiarów FPS (użytkownik ich zabronił).
- Jeśli przesuwasz lub dodajesz przeszkodę, zadbaj, by kolizja się zgadzała (kolizje powstają z tych samych danych, sprawdź jak).
- Nie zmieniaj fabuły ani mechanik. Jeśli punkt wymaga większej przebudowy, zrób najmniejszą sensowną poprawkę i opisz resztę.
- `npx tsc --noEmit` ma dawać 0 błędów. NIE uruchamiaj `npm run build` w projekcie i nie zmieniaj dist/. Kopie testowe buduj do ~/.local/temporary/sol-kolizje/c-test/.
- Pliki tymczasowe tylko w ~/.local/temporary/sol-kolizje/c-test/. Nigdy /tmp ani ~/.local/share.
- Okna otwieraj wyłącznie przez ~/.claude/skills/test-workspace/bin/test-ws (własna etykieta `cgra`), na końcu je zamknij. Nie dotykaj pulpitu claude-test-fps1 ani portów 8951/9351. Przykład builda testowego i sterowania kartą: ~/.local/temporary/sol-kolizje/fps/vite.config.mjs i ~/.local/temporary/sol-kolizje/hdr/cdp.mjs.
- Polecenia mają kończyć się w ok. minutę; długie dziel i uruchamiaj równolegle. Nie ubijaj cudzych procesów. Nie uruchamiaj subagentów. Niczego nie publikuj.

## Raport
~/.local/temporary/sol-kolizje/C-raport.md: punkt po punkcie: naprawione / to był skutek automatu / niezrobione i dlaczego, pliki i linie, ścieżki zrzutów, czego nie sprawdzono. To samo krótko w odpowiedzi.
