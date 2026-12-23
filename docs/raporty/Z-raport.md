# Raport: zarobki i kolekcje w Solnogrodzie

## Co działa
1. **Klasyki.** Wrak w stodole → [E] (zaliczka 18 000 zł, raz) → wrak znika, auto stoi w warsztacie Bogdana → zakup części, montaż (biała sól) → „Zatrzymaj i jedź” albo „Sprzedaj”. Zatrzymane auto: „Wyprowadź przed warsztat”, jazda (własne osiągi), jednorazowa nagroda za pokaz na Placu Wyborczym (6500, -2500, r=34).
2. **Leśne chatki.** Zawiniątko na ganku → [E]: list, znalezisko, sól, raz. Antyki sprzedaje Kantor „Salina” (zakładka soli).
3. **Zdjęcia dla „Kuriera”.** Biurko w redakcji → przyjęcie → Zenit [X] w miejscu i w kierunku motywu (±35°) → oddanie odbitki. Dobra godzina: +25% i sól.
4. **Kursy z Terminalu.** Przyjęcie → załadunek → zegar, stłuczki, zielone strzałki GPS i okienko kursu → wypłata. Usunięte dawne +4500 zł za każde kliknięcie.

Postęp: pole `jobs` w zapisie (cloneSave i sanitizeSave z normalizacją). Eksploracja: wszystkie 5 aut zatrzymane, bez zapisu.

## Pliki
- Nowe: `src/ui/JobsController.ts`, `src/engine/JobsWorld.ts`, `src/data/jobs.ts`, `src/engine/models/ClassicCars.ts`.
- Punktowe edycje: `main.ts`, `engine/Engine.ts`, `engine/models/Vehicles.ts`, `engine/CapitalWorldBuilder.ts` (garaż bez starego auta), `data/combat.ts`, `types/game.ts`, `systems/GameStore.ts`, `systems/AudioEngine.ts`, `ui/AgriEstateController.ts`, `ui/ExplorationController.ts`.

## Naprawione przy okazji (warto wiedzieć)
- Kantor/Agri używał `saltDust` (Pył Solny) jako złotówek; teraz `cashZloty`.
- `spawnVehicleNearPlayer` przycinał pozycję do limitu małego świata (auto lądowało w 1388, -1388).
- „Wyprowadź przed warsztat” wychodził z wnętrza tylko w silniku; teraz także w zapisie.

## Decyzje, które możesz zmienić
- Kurs tą samą trasą można powtarzać za 50% pieniędzy i soli, bo jednorazowe źródła soli nie wystarczają na 5 aut.
- Części można tylko kupić (w danych nie ma miejsc szukania).
- Klasyków nie ma w garażu [U]; wybiera się je w warsztacie (w eksploracji także w jej panelu).

## Jak sprawdzone
`npx tsc --noEmit`: 0 błędów (w trakcie pracy chwilowy błąd w cudzym `CapitalInteriors.ts`, już zniknął). Własny build testowy w przeglądarce, stan po przeładowaniu strony.

| Ścieżka | Wynik |
|---|---|
| Syrena: wrak → części → zatrzymanie → pokaz | 36 350 → 131 350 zł, raz, zostaje po przeładowaniu |
| Stratopolonez: wrak → części → sprzedaż (podwójny klik) | +390 000 zł raz |
| 12 chatek + 12 antyków | sól i sprzedaż raz |
| 2 zdjęcia (zły kadr odrzucony) | +7 100 zł raz |
| Kurs „Biała z Siódemki”, 1 stłuczka, przeładowanie w trakcie | +10 700 zł, +15 soli |

Obejrzane zrzuty paneli, 5 aut i rekwizytów są w `zarobki/` (`cars.png`, `front.png`, `orch.png`, `01–28.png`). Po oględzinach poprawione: wlot Syreny, biurko w redakcji, wiszące liście jabłoni.

## Czego NIE sprawdzono
- Testy używały skrótów: teleport zamiast długiej jazdy, sól do Stratopoloneza dopisana w konsoli, stłuczka kursu wywołana licznikiem.
- Warszawa, W123 i Porsche: obejrzane modele, bez przejścia wraku i renowacji (ten sam kod).
- Pozostałe 3 kursy i 4 zlecenia zdjęciowe, premia za godzinę, kurs po czasie i przepadnięcie, taxi w Warszawie/W123.
- Prowadzenie każdego auta „na wyczucie” i dźwięk silników; FPS (zgodnie z zasadami).
- W trybie eksploracji sprawdzony tylko stan aut i powrót do zwykłego zapisu.

## Dane dla mapy
`JOB_MAP_POINTS` z `src/data/jobs.ts`: `{id, kind, label, x, z}`; kind: `wrak`, `chatka`, `zdjecie`, `zaladunek`, `rozladunek`, `warsztat`, `redakcja`, `terminal`, `kantor`. Pozycje chatek biorą się z danych, więc przesunięcia innych agentów są uwzględniane.
