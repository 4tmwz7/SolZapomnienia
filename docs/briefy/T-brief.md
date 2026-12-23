# Trailer gry „Sól Zapomnienia: Kronika Zalanych” (ok. 2 min)

Prośba użytkownika, dosłownie: „zrobil 2 minutowy okolo trailer tej gry z footage z questow, roznych mechanik i troszke story, z ladna muzyka i efektami graficznymi animacjami i przejsciami”.

## Wynik
- `~/Projekty/SolZapomnienia/trailer/Sol_Zapomnienia_trailer.mp4`: 1:50–2:10, 1920×1080, 60 kl./s, H.264 yuv420p + AAC 320k/48 kHz, `+faststart`, głośność ok. −14 LUFS, true peak ≤ −1 dBTP.
- Raport do 40 linii: `~/.local/temporary/sol-kolizje/T-raport.md` (lista ujęć z timecode, co sprawdzone, czego nie, jak nagrać ponownie jedną komendą).

## Gra
- Projekt: `~/Projekty/SolZapomnienia` (Three.js r174, TypeScript, Vite; wszystko proceduralne; PRL 1987). NIE EDYTUJ projektu poza katalogiem `trailer/`: równolegle pracują w nim inni.
- Pracuj na własnej kopii: skopiuj `src`, `index.html`, konfigurację (i `public`, jeśli jest) do `~/.local/temporary/sol-kolizje/trailer/gra`, `node_modules` podlinkuj. Haki do nagrywania (np. `window.__engine`, `window.__store`) dodawaj tylko w kopii, najlepiej wtyczką Vite albo skryptem, żeby dało się je nałożyć na nowszą wersję źródeł.
- Fabuła i dialogi: `src/data/narrative.ts`, cele: `src/data/objectives.ts`, miejsca: `src/data/world.ts`, mechaniki: `src/engine/Engine.ts`, kinowe przejazdy: `playCinematic…`/`startCinematic…` w Engine. Nie wymyślaj fabuły ani funkcji, których w grze nie ma. Nie zdradzaj zakończeń.

## Dwa etapy
1. **Teraz:** scenariusz, muzyka, efekty, plansze i automat nagrywania. Zmontuj wersję roboczą z obecnej gry, żeby sprawdzić rytm. Potem zakończ turę z krótkim raportem.
2. **Po mojej wiadomości „źródła gotowe”:** powstają teraz nowe modele ludzi i aut oraz szybszy renderer. Odświeżysz kopię źródeł, nagrasz wszystko jeszcze raz tym samym automatem i wyrenderujesz wersję końcową. Dlatego całość ma się odtwarzać skryptem, bez ręcznego klikania.

## Materiał
- Historia: powrót do zatopionej wsi, brat, matka, sól i pamięć, śluzy i opadająca woda. Krótkie plansze tekstowe po polsku (z cytatami z gry), poprawna polszczyzna, bez angielskich wstawek.
- Questy: rozmowa z NPC, trop/artefakt, echo z sonaru, łączenie zeznań w Kodeksie, uruchomienie śluzy i opadanie wody.
- Mechaniki: sonar, Maluch/taxi, łódź, drezyna, walka, aparat Zenit, radio, pory dnia i pogoda, wnętrza, rajd lub kurier. Pokaż różne regiony mapy.
- Prawdziwy obraz z gry: najwyższa jakość (preset `best_fsr` albo lepszy, RT wysokie, cienie wysokie). HUD tylko tam, gdzie pokazuje mechanikę; w ujęciach kinowych ukryty.
- Własny ruch kamery (najazdy, orbity, przeloty nad wodą) jest mile widziany.

## Nagrywanie
Nagrywaj klatka po klatce, a nie na żywo: podmień `performance.now`, `Date.now` i `requestAnimationFrame` na zegar sterowany z zewnątrz, przesuwaj go o 1/60 s, po każdej klatce zgrywaj canvas (i HUD, jeśli ma być widoczny) przez CDP. Wtedy materiał ma równe 60 kl./s niezależnie od szybkości komputera. Odrzuć pierwsze klatki sceny, zanim ustabilizuje się obraz.

## Muzyka i dźwięk
Oryginalna, syntezowana przez Ciebie (Python/numpy, csound, sox – co jest w systemie); żadnych cudzych nagrań ani sampli bez jasnej wolnej licencji. Klimat: melancholijny analogowy syntezator lat 80. i ludowy motyw, narastanie, mocne wejście w połowie, wyciszenie na końcu. Montaż cięty do rytmu. Do tego efekty: puls sonaru, woda, silnik, uderzenia przy cięciach, szum radia.

## Obraz po nagraniu
Efekty i przejścia mają pasować do gry: falowanie i zalewanie kadru wodą, sól krystalizująca na krawędziach, puls sonaru odsłaniający następne ujęcie, przepalenie kliszy, przewijanie slajdów Zenita. Animowane napisy w kroju gry (sprawdź `src/styles/main.css`), plansza tytułowa na początku lub po otwarciu i na końcu. Umiar: przejście ma pomagać, nie dominować. Narzędzie dowolne z zainstalowanych (ffmpeg, Three.js/canvas, Python).

## Zasady maszyny
- Wszystko, co otwiera okno, wyłącznie przez `~/.claude/skills/test-workspace/bin/test-ws` (etykieta małymi literami, własny pulpit `claude-test-trailer`); przeczytaj najpierw skill `test-workspace`. Zamknij pulpit po pracy. Headless bez okna nie wymaga test-ws. Przeglądarka z dobrym GPU: `brave-origin-nightly` z osobnym `--user-data-dir`.
- Pliki robocze tylko w `~/.local/temporary/sol-kolizje/trailer/` (nigdy `/tmp` ani `~/.local/share`). Na koniec usuń surowe klatki. Pilnuj wolnego miejsca na dysku.
- `doas` zamiast `sudo`; nie instaluj pakietów systemowych. Niczego nie publikuj i nie wysyłaj na zewnątrz. Nie ubijaj cudzych procesów.
- Długie renderowanie dziel na części i puszczaj w tle; nie zajmuj wszystkich rdzeni, bo użytkownik pracuje na tym komputerze.
- Pracuj sam, bez kolejnych agentów.

## Sprawdzenie
Obejrzyj wynik: klatki co ok. 2 s jako arkusz oraz każde przejście z bliska. Szukaj postaci w ścianach, kamery w terenie, migania, czarnych klatek, uciętych napisów. Sprawdź `ffprobe`, głośność (`ebur128`) i synchronizację cięć z muzyką. W raporcie napisz uczciwie, czego nie udało się sprawdzić.
