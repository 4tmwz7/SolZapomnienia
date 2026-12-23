# H2 — test w grze (Haiku): raport

Tylko sprawdzanie, bez zmian w kodzie projektu, bez budowania. Gra na pulpicie `claude-test-fps1`, Eksploracja.
Zrzuty: `~/.local/temporary/sol-kolizje/haiku2/`. Zbieranie błędów (`window.error` + `console.error`) założone na początku i odczytane na końcu: **0 błędów**.

Uwaga metodyczna: część kroków zrobiłem przez hooki (`__e.placePlayerExterior`, `__e.exitInterior`, `__e.spawnVehicleNearPlayer`, flagę `explorationMode`), nie wyłącznie klawiszami. Każdy taki przypadek jest opisany poniżej.

## Tabela

| # | Punkt | Wynik | Dowód |
|---|---|---|---|
| 1 | Samolot: wsiadanie, rozbieg, start, lot ~20 s, kamera, wyjście | **Działa** (z uwagą: lądowanie w lesie) | `haiku2/p1b…p1g` |
| 2 | Wnętrza stolicy: 3+ budynki, wyjście na zewnątrz | **Działa** — sprawdzone 5/5 | `haiku2/p2_ratusz_wnetrze.jpg` |
| 3 | Metro: stacja, przejazd na inną, wyjście | **Częściowo — błąd** (stacja Solnogród-Centrum na zewnątrz) | `haiku2/p4_metro_start.jpg`, `p4_metro_peron.jpg`, `p5b…` |
| 4 | Zarobki: praca w stolicy, da się zacząć i zakończyć | **Działa** | `haiku2/p6…p10_oddane.jpg` |
| 5 | Śmierć i odrodzenie | **Niesprawdzone zwykłą drogą** (w Eksploracji niemożliwe); symulacja: odradza się | `haiku2/p11_odrodzenie.jpg` |
| 6 | Masyw: 60 s szlakiem, auto na `zarzecka` | **Częściowo** — pieszo 60 s OK; auto nie doszło do odcinka, uskok niesprawdzony | `haiku2/p12b_masyw.jpg`, `p15_auto_zarzecka.jpg` |

## 1. Samolot — działa
- Wilga już stała przed hangarem (zapis z poprzednich testów), więc **zakupu nie testowałem** (L-raport mówi, że był sprawdzony).
- Wsiadanie: stanąć w odległości < 7 m od samolotu (kod: `PlaneSystem.candidate`, `d < 7`), E. Przy dokładnie 7 m nie działa.
- Rozbieg: W 9 s + 7 s, samolot oderwał się od pasa. Lot: ArrowDown 3 s, po 16 s ok. 115 m wysokości, HUD ok. 221 km/h, kurs 000°. Widok z kabiny (V) przełącza się poprawnie.
- Obserwacja, nie błąd: `__e.plane.speed` to m/s (61 ≈ 221 km/h na HUD).
- Lądowanie: zszedłem z gazem 0 ze ok. 109 km/h i wylądowałem w lesie, komunikat „Wjechałeś w przeszkodę. Awionetka odholowana na lotnisko.” — samolot wrócił pod hangar. To jest zgodne z kodem (`speed > 14` przy kolizji), ale moje podejście nie było „łagodne” jak mówi podpowiedź w HUD. Nie wiem, czy samo lądowanie w polu bez przeszkód zadziała — nie sprawdziłem.
- Po odholowaniu: pierwsze E nie wysiadło (flaga `flying` dalej `true`), drugie E wysiadło na płycie, gracz na pozycji samolotu (3877, −9462). Nie wyjaśniłem, czemu pierwsze E nie zadziałało.

## 2. Wnętrza stolicy — działa
Sprawdzone: **Ratusz, Kawiarnia „Mozaika”, Redakcja, Podsłuchownia, Warsztat** (wymagane 3).
- Wejście: E z ok. 2–3 m od drzwi (`exteriorX/Z` z `world.ts`). W Redakcji E z 8 m też zadziałało, w Podsłuchowni z 8 m **nie** zadziałało (dopiero z 3 m). Wygląda na to, że wybiera najbliższy cel, ale nie zbadałem tego dokładnie.
- Chodzenie: W/A/S/D działa, wnętrze się renderuje (zrzut ratusza).
- Wyjście: E przy wejściu do wnętrza. Gracz wraca dokładnie na `returnX/Z` z definicji wnętrza, na zewnątrz przed budynkiem (Ratusz 6500,−2542; Kawiarnia 6320,−2404; Redakcja 6720,−2364; Podsłuchownia 5100,−4182; Warsztat 4200,−1780). Sensowne miejsca.

## 3. Metro/kolej — częściowo, znalazłem błąd
Trasa testowana: Nowy Brzeg (Podziemne Miasto) → Kopalnia S-47 → Solnogród-Centrum.
- **Działa:** Nowy Brzeg (peron, x 0, z ~25) → E → overlay „LINIA M-47 · PRZEJAZD TUNELOWY” → po ok. 4 s wnętrze Kopalni S-47 + toast „Stacja Kopalnia Soli S-47”.
- **Działa, bez animacji:** Kopalnia S-47 (peron ~11,12, E przy ~16,8) → po ok. 3,2 s gracz na zewnątrz, przy Solnogród-Centrum (6460,−2490). Brak overlayu przejazdu.
- **BŁĄD — stacja Solnogród-Centrum na zewnątrz:**
  - Kroki: stań na (6460,−2486) → prompt „Stacja Metra M-47 · Solnogród-Centrum / Przejazd linią M-47…” → **E**.
  - Obserwacja: nic się nie dzieje przez 1,5 s (brak przejazdu, brak zmiany pozycji, `transitActive = false`). Po ok. 3,2 s gracz **został przeniesiony do Podziemnego Miasta** (0, 46), z toastem „Wróciłeś linią M-47 pod Dolinę Starego Przypławu.”
  - Przyczyna (kod): `main.ts` ~491–520 — po `playCinematicMetroRide()` zawsze jest `setTimeout(3200)`, a gałąź `else` przenosi do `podziemne_miasto`. `Engine.playCinematicMetroRide` (`engine/Engine.ts` ~3737) wychodzi od razu, gdy `currentInterior !== 'podziemne_miasto'`. Na zewnątrz więc przejazd się nie zaczyna, a mimo to gracz jest przenoszony.
  - Ten sam mechanizm dotyczy Kopalni S-47: brak przejazdu, ale teleport po 3,2 s (działa, tylko bez animacji).

## 4. Zarobki — działa
Praca: „Dwóch panów, jeden słup”, Redakcja „Kuriera”, biurko fotoedytora (wnętrze).
1. Przyjmij zlecenie → status „W REALIZACJI”, komunikat „Zlecenie przyjęte. Zaznacz miejsce i jedź z Zenitem.”
2. Teleport przed słup (6474,−2536) — **przez hook**, nie piechotą (300 m). Zenit [X] → zdjęcie słupa z plakatami Kowala i Radeckiego → „Klatka naświetlona”, zostało 35 klatek. Kadr poprawny (zrzut `p8b_zdjecie.jpg`).
3. Wróciłem do biurka (wejście do redakcji z zewnątrz, E) → status „ODBITKA GOTOWA” → „Oddaj odbitkę · 2 400 zł” → „WYDRUKOWANE” → **„Honorarium: 2 400 zł.”**
- Zastrzeżenie: w Eksploracji portfel jest nielimitowany („9 999 999 zł”), więc zmiany gotówki nie widać. Potwierdzeniem jest komunikat o honorarium.

## 5. Śmierć i odrodzenie — niesprawdzone zwykłą drogą
- W Eksploracji nie da się umrzeć: `Engine.applyPlayerDamage` wychodzi na początku przy `explorationMode`, a `GameStore.applyPlayerDamage` resetuje HP do maksimum. Zwykłym sposobem nie da się „odebrać całego zdrowia”. Nie ma też suwaka HP w Panelu Eksploracji.
- Symulacja (poza normalną drogą): na chwilę ustawiłem `explorationMode = false` w `__gs` i `__e`, wywołałem `__e.callbacks.onPlayerDamaged(9999)`, potem przywróciłem flagi.
- Wynik: gracz odradza się w **Starym Przypławiu** (−10, −330), wychodzi z wnętrza, HP pełne (215/215), pojawia się monolog „Myśli hydrologa · po zeznaniu” (26 linii, idzie sam, reaguje na SPACJĘ). Ruch działa, monolog nie blokuje chodzenia.
- Uwaga: `respawnAtCamp()` wywołuje `saveNow()`. Symulacja mogła zapisać stan do zapisu w testowej przeglądarce. Nie sprawdziłem tego.

## 6. Masyw — częściowo
- **Pieszo, 60 s:** teleport na (11850, −11060). Pierwsze W zablokowało się przy z ≈ −11096 (stok/przeszkoda), A i D działały. Następnie szedłem A (zachód) ok. 60 s: x 11850 → 11500, z ≈ −11096, bez utknięcia, wysokość 974–1026 m. **Nie szedłem dokładnie po narysowanym szlaku** (dane `massif.ts`: (11880,−11100) → (11816,−11094) → (11760,−11122)…); po ok. 100 m odszedłem od linii, idąc prosto na zachód.
- **Autem na `zarzecka`:**
  - Pierwsza próba: spawn przy (12590, −9300), gaz W → auto pojechało **na zachód, w pole, ok. 400 m od drogi** (x 12510 → 12163). Dalej nie sprawdzałem, bo auto wyjechało poza drogę.
  - Druga próba: spawn na drodze przy (12600, −9555). Auto stanęło **w poprzek drogi**, zablokowane barierą (`carStuck` ≈ 3, zrzut `p15`). Gaz i skręt A/D nie wyprowadziły go na drogę. Do (12599, −9690) nie doszedłem.
  - Nie sprawdziłem, czy auto wpada w uskok — nie dojechałem do odcinka.
- Obserwacja: spawn auta (`spawnVehicleNearPlayer`) zawsze ustawia je w jednym kierunku (W = 270°), niezależnie od drogi, więc na wąskiej drodze trzeba je najpierw obrócić.

## Lista do poprawy (bez poprawiania kodu)
1. **Metro, stacja Solnogród-Centrum na zewnątrz:** E nie robi przejazdu, a po 3,2 s gracz trafia do Podziemnego Miasta z toastem „Wróciłeś…”. Pewny błąd (`main.ts` ~491 + `Engine.playCinematicMetroRide`).
2. **Metro z Kopalni S-47 na zewnątrz:** brak animacji przejazdu (ten sam guard w `playCinematicMetroRide`).
3. **Lądowanie samolotu w lesie:** zgodne z kodem, ale podpowiedź HUD i zachowanie się rozjeżdżają; warto sprawdzić, czy to zamierzone.
4. **Pierwsze E po odholowaniu samolotu:** nie wysiadło; nie wiem dlaczego (do sprawdzenia).
5. **Niejednoznaczny zasięg E przy drzwiach** (Podsłuchownia z 8 m nie działa, Redakcja z 8 m działa).
6. **Auto na `zarzecka`:** nie dojechało do uskoku, nie ocenione.

## Czego NIE sprawdzono
- Zakup samolotu i lądowanie na czystym polu.
- Przejazd metrem z Solnogród-Centrum w wersji poprawnej (bo jej nie ma).
- Śmierć w prawdziwym trybie fabularnym (poza Eksploracją).
- Autem: uskok przy (12599, −9690).
- Dialogi po E z NPC w wnętrzach (tylko otwarcie wnętrz).
- Dźwięk, FPS (nie mierzone, zgodnie z poleceniem).
