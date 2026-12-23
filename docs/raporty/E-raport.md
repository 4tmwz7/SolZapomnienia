# Raport wdrożenia: Tryb Eksploracji („Sól Zapomnienia”)

## Zakres zmian (plik:linia)

### 1. Ochrona zapisu i jedno źródło prawdy (`gameStore.exploration`)
- `src/types/game.ts:721` — pole runtime `exploration?: boolean` w `GameSnapshot` (poza `SaveData`).
- `src/systems/GameStore.ts:889-893` — jedno źródło prawdy `gameStore.exploration` (`private explorationMode = false`).
- `src/systems/GameStore.ts:1150-1259` — `enterExplorationMode()` (włącza blokadę przed mutacją stanu, zachowuje bieżące ustawienia gracza, odblokowuje w pamięci 20 regionów, 18 wnętrz, wszystkie artefakty, echa, zeznania, audycje, 4 bronie poz. III, umiejętności max, 5 pojazdów, kryjówkę, wszystkie `ownedGear`/`ownedSupplies` i zasoby bez limitu) oraz `exitExplorationMode()` (anuluje timery, wczytuje prawdziwy zapis z `localStorage` i dopiero potem zdejmuje blokadę).
- `src/systems/GameStore.ts:1136,1733,2372-2392,2462-2532` — centralna blokada zapisu w warstwie storage: `scheduleSave`, `writeStorage`, `removeStoredSave`, `saveNow`, `flushSave`, `clearSave`, `importSaveJson`, `reachEnding` (obejmuje także `beforeunload`, `pagehide`, `visibilitychange`).
- `src/systems/GameStore.ts:1465-1645,1874-2055` — nieograniczone pieniądze, Pył Solny, amunicja, zioła i nieśmiertelność gracza w Trybie Eksploracji (zakupy/crafting/strzały/leczenie niczego nie odejmują).
- `src/ui/RadmorWalkieController.ts:212,714` — blokada zapisu klucza `sol_radmor_v1` w Trybie Eksploracji oraz `reloadFromStorage()`.
- `src/ui/PrlClassicsController.ts:469,495,569,886-889` — blokada zapisu kluczy `sol_prl_wilk_hs_v1` i `sol_prl_news_v1`, odblokowanie wszystkich numerów „Głosu Solnika” w Eksploracji oraz `reloadFromStorage()`.
- `src/main.ts:931-953,1066-1086` — zatrzymanie synchronizacji pozycji silnika do `gameStore` na ekranie tytułowym i ekranie epilogu (`onTitleOrEnding`), dzięki czemu powrót z Eksploracji do menu nie może uruchomić opóźnionego autozapisu ani nadpisać pozycji gracza.

### 2. Panel Eksploracji, lot, odblokowanie mapy i menu
- `src/ui/ExplorationController.ts` (nowy plik) — Panel Eksploracji pod wolnym klawiszem `[I]` w stylu `.szx-sheet`, wszystko po polsku, tekst `>= 11 px`, zamykany przez `Esc` / `[I]`: 4 poziomy rzeki, 4 pory dnia + `+3 godz.`, 5 rodzajów pogody, przełącznik swobodnego lotu / przenikania, przeciwnicy wł./wył., postawienie przy graczu każdego z 5 pojazdów oraz łodzi Józefa, listy szybkiego przeniesienia do 20 regionów i 18 wnętrz (+ wyjście na zewnątrz).
- `src/engine/Engine.ts:2530-2535,3684-3915` — `setExplorationMode`, `setEnemiesDisabled`, `setFlyMode` + bezpieczne lądowanie `landFromFly` przez `CollisionWorld.findFree` (nigdy w bryle ani pod terenem), `stepFly` (`W/S/A/D`, `Spacja`/`PageUp` góra, `C`/`PageDown` dół, `Shift` szybciej), `setTimeOfDayHour`, `spawnVehicleNearPlayer`, `spawnBoatNearPlayer`.
- `src/engine/Engine.ts:4264-4274,5240-5265,5674-5705,6564-6585,6720-7090,7650-7685,8310-8340,8860-8995` — zdjęcie w Trybie Eksploracji blokad wody (`accessibleAtWater`, `minWaterLevel`, `wadeDepth`, `TAXI_MAX_DEPTH`, drzwi wszystkich 18 wnętrz, drezyna, sonar, wyławianie skrzyń, Monolit) oraz nieśmiertelność i brak zużycia amunicji / energii lampy.
- `src/ui/HudController.ts:127-132,1120,1351,1382,1500-1695,1936,2010,2122,2503,2644-2670,4347-4399,4645-4755,4901-4932,5362,5560-5586` — przycisk „Tryb Eksploracji” w menu głównym, karta „Eksploracja” zamiast „CEL”, `∞` przy portfelu/amunicji/ziołach/lampie/Pyle Solnym, brak zamykania wątków pobocznych i zakończeń fabularnych, brak wymogów przy śluzach i dialogach, aktywne wszystkie 20 przystanków szybkiej podróży, kliknięcie dowolnego miejsca na mapie `[M]` przenosi gracza (a PPM lub przełącznik stawia znacznik trasy GPS).
- `src/ui/ExtrasController.ts:65,502,522,640,882-928,1043,1277-1405,1595-1602,1660,1712` — przycisk `[I] Eksploracja` na pasku skrótów (widoczny tylko w Trybie Eksploracji), `∞` w sklepie/garażu/straganie, widoczność wszystkich ikon na minimapie, wyłączony import/eksport zapisu w Eksploracji.
- `src/ui/ObjectiveGuide.ts:71-80` — ukrycie celu, znacznika celu, strzałki i linii celu w Trybie Eksploracji.
- `src/ui/TutorialController.ts:153-208` — całkowite wyłączenie samouczka i podpowiedzi w Trybie Eksploracji.
- `src/ui/HelpCard.ts:71` — dopisanie skrótu `[I] Panel Eksploracji (w Trybie Eksploracji)` do Pomocy `[F1]`.
- `src/main.ts:37,91-106,354,468,974-1120,1308,1479-1605,1699` — spięcie `ExplorationController`, obsługa `onExplorationMode` (bez intro, z jednym krótkim dymkiem informacyjnym) i `onExplorationTeleport`, wyłączenie przerywników filmowych i kinowego PKS w Eksploracji.

---

## Wyniki weryfikacji kryteriów 1–7

Testy uruchomiono na odizolowanej kopii zbudowanej poza projektem (`~/.local/temporary/sol-kolizje/explo/dist`) w osobnym pulpicie `test-ws` (`claude-test-explo`, `1600x960`) i osobnym profilu Chromium (`~/.local/temporary/sol-kolizje/explo/profile`).

1. **Kryterium 1 (Ochrona zapisu — bajt w bajt):** **ZALICZONE**
   - Zapis bazowy zwykłej gry (5 950 zł, poz. 3, woda +2,3 m, pozycja `(246.9, -238.25)` + klucze `sol_radmor_v1`, `sol_prl_wilk_hs_v1`, `sol_prl_news_v1`).
   - W Trybie Eksploracji zmieniono wodę, kupiono zaopatrzenie i saturator (portfel i Pył Solny bez ubytku, HUD `∞`), użyto Radmoru `[N]`, otwarto wszystkie 4 numery gazety „Głos Solnika” `[Z]` (wszystkie odblokowane), uruchomiono grę LCD „Wilk i Zając”, zrobiono zdjęcie Zenitem `[X]` (`photoCount: 1`), wejścia do 3 wnętrz (`dom_matki`, `krypta_katedry`, `podziemne_miasto`), wywołano `saveNow()`/`flushSave()`/`importSaveJson()` i odczekano > 500 ms.
   - Porównanie całego `localStorage` bajt w bajt: po powrocie do menu `true`, po odświeżeniu strony `true`, po ukryciu i zamknięciu karty `true`.
   - Najmniejszy zmierzony rozmiar czcionki w Panelu Eksploracji: `11 px`.
2. **Kryterium 2 („Kontynuuj” po eksploracji):** **ZALICZONE**
   - Po kliknięciu „Kontynuuj” przywrócono dokładnie: `5 950 zł`, `poziom 3`, pozycję `(246.9, -238.2)`, poziom wody `2` (zarówno w store, jak i w silniku), kartę `CEL` i `exploration === false`.
3. **Kryterium 3 (Pusty profil):** **ZALICZONE**
   - Przed wejściem: `localStorage.length === 0`, brak przycisku „Kontynuuj”.
   - Po wejściu w Eksplorację, zmianie wody, teleporcie, zakupie, zdjęciu, odczekaniu na autozapis, powrocie do menu i odświeżeniu: nadal `localStorage.length === 0` i brak przycisku „Kontynuuj”.
4. **Kryterium 4 (5 pojazdów, 18 wnętrz, 20 regionów):** **ZALICZONE**
   - Wszystkie 5 pojazdów (`maluch`, `fiat125p`, `polonez`, `wolga`, `wsk125`) postawiono przez Panel, zajęto miejsce za kierownicą i przejechano nimi dystans (`0.61–5.30` jedn.).
   - Wejście działa do wszystkich `18/18` wnętrz (w tym `podziemne_miasto`, `krypta_katedry`, `archiwum_obiektu_04`).
   - Przeniesienie działa do wszystkich `20/20` regionów.
   - Dodatkowo sprawdzono: `20/20` aktywnych przystanków na mapie `[M]`, przeniesienie kliknięciem na mapie (`605` jedn.), prawy klik jako znacznik GPS, przywołanie łodzi i wyłączenie przeciwników.
5. **Kryterium 5 (Lot i 20 losowych lądowań):** **ZALICZONE**
   - Lot aktywny (`W/A/S/D` + `Spacja` + `Shift` przesunął gracza w poziomie o `24.6` i w górę o `17.7`).
   - W 20 losowych punktach na całej mapie: **0 razy w bryle kolizji** (`inCollider: 0`) i **0 razy pod terenem** (`underTerrain: 0`).
6. **Kryterium 6 (Zwykła „Nowa Ekspedycja”):** **ZALICZONE**
   - Ma kartę `CEL`, aktywny samouczek (`.coach` widoczny), ograniczone pieniądze (`2 500 zł`), ukryty i zablokowany Panel Eksploracji (`[I]` nie otwiera panelu) i tworzy zapis `sol_zapomnienia_save_v1`.
7. **Kryterium 7 (`npx tsc --noEmit`):** **ZALICZONE**
   - `0` błędów kompilacji TypeScript.

---

## Czego nie sprawdzono

- Nie testowano ręcznej jazdy padem (gamepad) w trybie lotu ani pełnego ukończenia minigry „Wilk i Zając” do pobicia rekordu punktowego przez rzeczywistą rozgrywkę (zablokowanie zapisu rekordu zweryfikowano przez warstwę `writeHighScore` i uruchomienie gry LCD).
- Nie przechodzono ręcznie przez zewnętrzne drzwi pieszo do każdego z 18 wnętrz osobno (wszystkie 18 wnętrz otwarto z Panelu, a zdjęcie warunku `accessibleAtWater` na drzwiach zewnętrznych zweryfikowano w kodzie `Engine.ts:6967`).

---

## Zrzuty ekranu

- Menu główne z zapisem i przyciskiem „Tryb Eksploracji”: `~/.local/temporary/sol-kolizje/explo/screen-menu-with-save.png`
- Menu główne na pustym profilu: `~/.local/temporary/sol-kolizje/explo/screen-menu-empty.png`
- HUD Trybu Eksploracji (karta „Eksploracja”, `∞`, dymek powitalny, `[I] Eksploracja`): `~/.local/temporary/sol-kolizje/explo/screen-explo-hud.png`
- Panel Eksploracji (`[I]`): `~/.local/temporary/sol-kolizje/explo/screen-explo-panel.png`

Środowisko testowe (`claude-test-explo` oraz lokalny serwer HTTP na porcie `4189`) zostało zamknięte po zakończeniu testów.
