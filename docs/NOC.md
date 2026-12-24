# Dziennik nocnej pracy (23/24 grudnia, do 6:00)

Plik roboczy: na koniec wnioski trafiają do PROJEKT.md, a ten plik znika.
Narzędzie pomiaru: scratchpad `noc/pom.mjs` (41 miejsc, wynik bazowy `noc/b0.log`).

- [x] A. Rzeki, strumienie i jeziora województwa: woda, brzegi, roślinność, bez neonowej zieleni
- [x] B. Jednolite drzewa (masyw, autostrada, Szyb-7, stolica) z poziomami szczegółów
- [ ] C. Gęste lasy i ciekawszy otwarty teren
- [x] D. Miejsca: tężnie, warzelnie, ośrodek, PGR, skansen, zalew
- [x] E. Góry wokół doliny
- [x] F (start 19,8 → 13,7 s liczenia, pamięć 842 → 553 MB). Pamięć i czas startu
- [ ] G. Modele

Zrobione po północy (do PROJEKT.md): twarze i dłonie (Head.ts), zwierzęta (critterModels.ts), tłum z dwoma poziomami
(CrowdKit `far` w InstanceCulling), trawniki miasta (cityLawn.ts + cityTurf), nawierzchnie ulic (CityStreetsMesh aLane),
okna z zasłonami i witryny (CityArchitecture), pakowanie siatek (packGeometry.ts, MeshKit z indeksem): pamięć 624 → 521 MB.

### ok. 2:20 — dolina, Szyb-7, nawierzchnie
- `paving.ts`: nawierzchnie z jednego shadera (asfalt, płyty, kostka, żwir, szosa, polna, farba) + deszcz (`rainOnRoads`); plac bez osi podaje połówkę 1e5, bo przy 1000 punkty z |z|>1000 wpadały w „pobocze”.
- `szybYard.ts`: obejścia Osady Szyb-7 na `Kit` z wildKit; `yardGap` steruje trawą i kolorem gruntu.
- `TerrainRim`: wąski ścieg po prawdziwym gruncie zamiast wiszącego pasa. `twoFaced.ts`: szyldy czytelne z obu stron.
- Dolina: `valleyTurf` (udział trawy z gruntu) karmi źdźbła LandscapeBuilder; pod wodą się nie rysują, po zmianie poziomu odświeżają się same.
- Shader gruntu: żwir w skali 29 m udawał bruk, zastąpiony szumem; mokry grunt błyszczy tylko w zagłębieniach.
- `atmosAmount`: w dolinie mgła słabnie z wysokością (stoki były białe pod ciemnymi drzewami).
- Zrzuty z dna doliny rób z `WODA=0`, przy wysokiej wodzie kamera jest pod lustrem.
