# Zwiastun — raport końcowy (wersja 2, dramatyczna)

**Finał:** `~/Projekty/SolZapomnienia/trailer/Sol_Zapomnienia_trailer.mp4` (2:05,1; 188 MB)
**Lekka kopia do recenzji:** `~/.local/temporary/sol-kolizje/trailer/helium/final_lekka.mp4` (14 MB)
**Całość od nowa jednym poleceniem:** `~/.local/temporary/sol-kolizje/trailer/automat/zrob.sh` (ok. 15 min)
Uwaga: `zrob.sh` kopiuje bieżące `src/` (odmrożone po nagraniach), więc nagra już nowszą grę. Sam montaż z obecnych ujęć: `trailer/automat/montuj.sh PLIK.mp4`.
Samego `zrob.sh` od początku do końca nie przeszedłem po poprawkach: pierwszy przebieg przerwało zawieszenie, resztę uruchomiłem częściami.

## Co się zmieniło i dlaczego jest dramatyczniej
- Wszystkie 30 ujęć nagrane od nowa na zamrożonych źródłach (kopia i build 18:12, `tsc` 0 błędów).
- Łuk: niepokój → groźba (Marek, Tomasz, oczy) → cisza → uderzenie 0:57,6 → pościg → Dzwonnik → seria 14 cięć → cisza → „Wybierz, synu.” → tytuł.
- Historia prowadzi: 14 cytatów dosłownie z gry, tytuł po „Matka twoja była ostatnia.”. Noc, burza, cztery czarne pauzy, ujęcia coraz krótsze (do 0,3 s).
- HUD tylko w karcie tropu, Kodeksie, radiu i Zenicie. Nowa, ciemniejsza muzyka i więcej efektów, wszystko z własnej syntezy.
- Z automatu wyszły moje zastępniki tego, co gra robi już sama; pojazd przez store, wnętrza przez drzwi.

## Sprawdzone na pliku końcowym
- H.264 High yuv420p 1920×1080, 60 kl./s, 7506 klatek, AAC 48 kHz 320 kb/s, faststart. Głośność −14,0 LUFS, szczyt −1,2 dBTP, LRA 16 LU.
- Brak powtórzonych klatek i migotania, czerń tylko zaplanowana, cięcia na takcie. Najwyżej 3 błyski/s (76. i 82. sekunda).
- Obejrzane: arkusz co 2 s i każde przejście w 5 klatkach. Częściowych czarnych kwadratów nie ma.
- Przy tej kontroli znalazłem i poprawiłem: fałszywe barwy w przejściach, do 6 błysków/s (pociąg, piorun), czarną wstawkę w serii, napisy na latarni.

## Poprawki po recenzji Heliuma (muzykę odsłuchał Helium, ja nie)
- Plansze tytułowe: tło bez świateł i bez turkusowego kręgu, podtytuł czyta się „KRONIKA ZALANYCH”.
- 1:26–1:30 i 1:43: przeciwnik to ciemna sylwetka ze świecącymi oczami (dograne z kopii z 18:12, zmiana tylko w automacie).
- Radio i Kodeks: mniejsze zbliżenie, całe panele w kadrze. Dolne wiersze listy w Kodeksie ucina sam przewijany panel gry.

## Niesprawdzone
- Płynność oceniona z klatek, nie z odtwarzania.

## Zawieszenie na „monolit”
- To nie gra. Jedna przeglądarka nagrała 15 ujęć i przekroczyła limit pamięci danych 8 GiB (dziennik jądra 18:18:54), karta padła, a automat czekał bez końca.
- Teraz: świeża przeglądarka na ujęcie, wykrywanie awarii i zastoju (25 s), limit czasu, jedna powtórka (sprawdzone wymuszoną awarią).

## Uwagi do gry (src/ nietknięte)
- Fala Dzwonnika (`buildSoundWave`, Engine.ts:2200) to twarda, jednolita ściana i przecina kamerę. Smuga dzwonu katedry z bliska to duża płaska zielona plama.
- Błysk strzału z lampy to stożek o ostrych krawędziach. Piorun gaśnie w jednej klatce. Rakieta leci według kamery, nie według zwrotu postaci.
- W zwiastunie zmiękczyłem lampę, falę i dzwon oraz przyciemniłem Dzwonnika, więc w grze wyglądają inaczej.
- Surowe ujęcia (ok. 2 GB, także nieużywane z wersji 1) zostały w `trailer/ujecia`.
- Kodeks po każdym kliknięciu w tropy otwiera się od nowa: przez ok. 0,1 s przygasa i prześwituje świat (widać też w zwiastunie, 0:40–0:42).
