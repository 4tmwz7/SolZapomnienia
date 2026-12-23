# T2 — masyw na północnym wschodzie: raport

## Co powstało
- Prostokąt x 8400…15000, z −15000…−9200. Główny szczyt **Śpiący Górnik 2000 m** (profil śpiącego rycerza, urwisko północne ok. 440 m, krzyż, łańcuchy), do tego 7 szczytów 1080–1620 m.
- **Zielone Oko** (lustro 1050 m) i **Czarny Kaganiec** (1400 m), próg z wodospadem, schronisko, drogi, szlaki z oznaczeniami, kolejka, bacówka, GOPR, grota, szybowiec, sztolnia, skrytki, kontemplacje, zwierzęta i ludzie, dwa przystanki szybkiej podróży.

## Pliki
- Nowe: `src/data/massif.ts`, `src/engine/massifTerrain.ts`, `src/engine/MassifBuilder.ts`.
- Punktowo zmienione: `Terrain.ts`, `CapitalWorldBuilder.ts`, `SceneBuilder.ts`, `LandscapeBuilder.ts`, `FarView.ts`, `PlaneSystem.ts` (pułap 2600), `Engine.ts` (kolizje stromizn, upadek, kolejka, woda w jeziorach, interakcje), `MountainZoneBuilder.ts` (tylko `export`), `data/monologues.ts`, `data/world.ts`, `main.ts`.
- `wildlands.ts` i `wildTerrain.ts` **nie** były zmieniane.

## Ostatnie poprawki (wg uwag)
- Skała: ławice słabsze, pochylone i porwane, pionowe żleby, piargi.
- Brzegi: kamienisty pas zamiast białej obwódki; na górnym jeziorze porwany lód.
- Wodospad: jedna gęsto próbkowana, białawsza wstęga.
- Las: świerki do ok. 1200–1300 m, wyżej kosodrzewina (InstancedMesh).
- `zarzecka`: uskok ok. 12 m przy (12599, −9690) usunięty niweletą w `massifTerrain.ts` (stała `APPROACH`; nawierzchnię nadal kładzie WildlandsBuilder). Wg analizy nachylenie 2%.
- Naprawiony błąd: przy graczu nad jeziorem globalna tafla wody wychodziła na 1050 m i zalewała dolinę.

## Dla mapy (koordynator)
`src/data/massif.ts`: `MASSIF_AREA`, `MASSIF_PEAKS`, `MASSIF_LAKES`, `MASSIF_ROADS`, `MASSIF_TRAILS`, `MASSIF_PLACES` (bez THREE).

## Sprawdzone
- `tsc --noEmit`: bez błędów; build testowy działa.
- Analiza terenu w node (z założoną płaską podstawą 30 m): drogi maks. 0,235 (ok. 13°), szlaki maks. 0,68.
- Zrzuty obejrzane w `tatry/`: `a1` masyw od południa, `c1` sylwetka z miasta, `k1` szczyt z krzyżem, `z2` Zielone Oko z góry z lasem i wodospadem (przed zwężeniem jasnego pasa przy brzegu), `s1` schronisko i brzeg, `k2` Czarny Kaganiec, `w1` próg.

## Czego NIE sprawdzono albo co ma wady
- Nie przejechano dróg, nie przejechano styku z `zarzecka` i nie wejdzono szlakiem na szczyt fizyką gracza.
- Nie testowano: przejazdu kolejką, interakcji i skrytek, upadku, rozbicia samolotu, szybkiej podróży, mapy [M].
- Brak zrzutów: północnej ściany, obwodnicy, serpentyn, widoków ze szczytu w 4 strony, świtu, nocy, mgły.
- Brak pomiaru `renderer.info` i FPS. Gęstszy las podniósł liczbę trójkątów w oknie przy graczu — warto zmierzyć.
- Konsola przeglądarki nie była przeglądana pod kątem ostrzeżeń.
- Chaty i auta z `capitalStory.ts`: proste wyszukiwanie nic nie znalazło w tym prostokącie, ale dokładnie nie sprawdzono.
- Sylwetka rycerza z miasta jest słaba: w jasny poranek to płaska, szara bryła i profil twarzy słabo się czyta.
- Wierzchołek pod krzyżem jest z bliska gładki (mało skalnej faktury).
- Drogi mają miejscami duże nasypy i wykopy: ok. 90 m (`na_sztygara`, koło (9319, −12224)), ok. 65 m (`na_warzelna`, koło (13800, −10750)), ok. 40 m (`na_przelecz`). Szlak na szczyt ma nasyp ok. 56 m koło (11712, −12429).
