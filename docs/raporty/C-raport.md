# Raport C — uwagi z recenzji wideo

Zrzuty: `~/.local/temporary/sol-kolizje/c-test/` (headless Chromium, bez okien). Bez `npm run build` w projekcie, dist/ nietknięte, bez pomiarów FPS, bez subagentów. Procesy testowe (8973, 9373) zamknięte.

**`npx tsc --noEmit`: ostatnio 1 błąd, nie z moich zmian** — `src/engine/Engine.ts:464`, `buildMotorcycleRider` (PersonSpec bez `prop`), kod dopisywany równolegle przez innego agenta. Po moich wcześniejszych partiach było 0 błędów.

| # | Stan | Co i gdzie | Zrzut |
|---|------|-----------|-------|
| 1 | naprawione (błąd gry) | Balkony miały podwójnie doliczoną wysokość terenu. SceneBuilder.ts, addBlock (`rowY`). | s1, s2b |
| 2 | częściowo / złudzenie | Słup NIE stoi w torze: z danych żaden słup nie jest bliżej niż 4 m od szyny, z góry stoi ok. 6 m obok — nie przesuwałem. Dodany kozioł oporowy z kolizją (buildStation). | s2, s2b |
| 3 | naprawione | Belka łożyskowa, oś, bęben, liny z uchwytami (pętla śluz w SceneBuilder.ts). | s3 |
| 4 | naprawione | Miękkie smugi zamiast kół, świecące widmowe szyny (+2 draw calle tylko gdy pociąg widoczny). WorldEvents.ts, buildTrain/updateTrain. | s4, s4b |
| 5 | naprawione, z zastrzeżeniem | „Kopuła” to stożek błysku: 48 segmentów, zanik Fresnela i ku końcom. Ostra linia przecięcia z taflą wody zostaje. Engine.ts. | s7 |
| 6 | naprawione | Miękka tekstura cząstek, płaszczyzny zwrócone do kamery. Engine.ts, updateCombatFx. | s7 |
| 7 | naprawione | „GPS” → „znacznik trasy” / „strzałki na drodze”; „Kaseta (MP3)” → „Kaseta (własne nagrania)”. main.ts, HudController, ExtrasController, HelpCard, TutorialController, PrlClassicsController, RadmorWalkieController, CarRadioPlayer. | — |
| 8 | artefakt automatu (z kodu) | Zwykła ścieżka garażu zapisuje aktywny pojazd (syncEngineFromStore → swapVehicleModel). Automat podmieniał model bez zapisu. Nie klikałem tego w grze. | — |
| 9 | naprawione + artefakty | Dialog chowa resztę HUD (main.css). Nazwy na minimapie pełne, w dwóch liniach (ExtrasController; samego minimapowego widoku po zmianie nie oglądałem). „Dno Rzeki” we wnętrzu i nieaktualny cel „Wejdź do: Dom matki”: automat wołał tylko engine.enterInterior. | s12, s13 |
| 10 | naprawione | Ze znaczników bliżej niż 3,2 m świeci tylko najbliższy graczowi (było 2,2 — za mało: kubek i spis dzieli 2,8 m); tylko wygląd. Plamy soli z miękkimi brzegami. Engine.ts updateInteriorVisuals, InteriorBuilder.ts addFootprints. | s10 (przed 3,2), s13 |
| 11 | naprawione, sprawdzone częściowo | Drzewa i martwe drzewa bliżej niż 3,5 m od toru nie powstają (więc i nie mają kolizji); HANDCAR_PATH przeniesione do Terrain.ts. Oczepy na istniejących słupach nad wodą. Wywrócone pnie nie są filtrowane. Nie przejechałem całej trasy. | s8 |
| 12 | naprawione | „Widmo przy Kinie „Bałtyk”” (GHOST_TITLES w ExtrasController — pozostałe podpisy z nazw miejsc też). Przy otwartym albumie przyciski się przesuwają. | s16 |
| 13 | naprawione, ostatnia poprawka bez zrzutu | „108” mieści się w skali; spójne „F / Esc zamknij”. Na s14 „107” stykało się ze „108”, więc etykietę 107 usunąłem (kreska zostaje). HudController.ts, main.css. | s14 |
| 14 | naprawione | Drezyna techniczna: platforma, koła, poręcz, skrzynia silnika, bęben, łopaty. InteriorBuilder.ts. | s11 |
| 15 | naprawione | Delikatne światło krawędziowe płaszcza. Engine.ts addRimGlow. Na zrzucie model wymuszony jako widoczny. | s9 |
| 16 | element gry, złagodzony | Zielona „ściana” to fala zdarzenia „Dzwon Katedry” — zmiękczona (WorldEvents.ts). Płaska podstawa hełmu: ciemne wnętrze i połamane krokwie (SceneBuilder.ts). Z przodu nadal czyta się jako duży ciemny otwór; dolny pas fali jest jasny. | s5, s6 |

## Nie sprawdzone / do uwagi
- Punkty 8 i minimapa z p. 9 tylko z kodu; poprawka etykiety radia bez nowego zrzutu.
- W wizjerze Zenita widać panele HUD (s15, s16) — spoza listy, nie ruszałem.
- HudController.ts był równolegle refaktorowany (SatelliteMap.ts); moje zmiany po tym zostały.

## Linie (w chwili pisania; pliki są edytowane równolegle)
SceneBuilder.ts: balkony ~4358, nearHandcar 3018–3031, hełm ~8723 · Engine.ts: pomocnicze 910–951, Dzwonnik 1531, oczepy 2031, cząstki 2842, błysk 2886, znaczniki 6115 · WorldEvents.ts: pociąg 348–435 · ExtrasController.ts: 268, 399 · HudController.ts: 4892 · main.css: 131, 4315 · InteriorBuilder.ts: plamy 1292, drezyna ~11214.
