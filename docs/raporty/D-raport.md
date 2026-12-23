# D — północ i zachód (dzicz)

## Dla T2 i mapy: aktualne położenie
Zwolniony dla masywu jest **prawy górny róg: x > 8300, z < -8900** (moja rzeźba i oczka wygaszają się tam). Lewy górny róg zostaje bez zmian.
- RTCN (maszt) (7000, -12200), Skansen (7000, -13700), PGR (3200, -14000), Poligon (10500, -8450).
- Radioteleskop (-7800, -11750), Kurhany (-5200, -12950), Wielka Toń (-9200, -10200) r 600.
- Dojazdy do masywu: szosa `jeziorna` kończy się w (8300, -11300), `zarzecka` z Zarzecza w (12600, -9700).
- Wysokość świata: `rawHeight` w CapitalWorldBuilder.ts = `landHeight(wildHeight(naturalHeight))`; niwelety moich dróg liczą się z `naturalHeight`.

## Co jest zrobione
- Pliki: `src/data/wildlands.ts`, `src/engine/{wildTerrain,wildKit,wildPlaces,WildlandsBuilder}.ts`; małe wpięcia w CapitalWorldBuilder.ts, FarView.ts, SceneBuilder.ts, Engine.ts, main.ts, data/world.ts, data/monologues.ts.
- 17 miejsc (Tężnie, zalew z zaporą, kamieniołom, klasztor, wiatraki, warzelnie, leśniczówka, wieża, tartak, zamek, ośrodek, maszt, poligon, PGR, radioteleskop, skansen, kurhany).
- Drogi 107,7 km z mostami i drogowskazami, rzeka Solanka, 11 strumieni, 188 oczek, nieregularne jeziora, rzeźba terenu.
- 16 POI, 8 skrytek, 6 miejsc kontemplacji, 3 przystanki szybkiej podróży. Bez zmian w SaveData (skrytki idą przez `lootedProps`).
- Żywe drzewa to teraz zestaw agenta K (`landTrees.treeKit`); z wildKit.ts zostały martwe drzewa, trzciny i wrzos.
- Poligon: wydmy, leje, okopy, wrzos, brzozy.

## Dane mapy
`WILD_PLACES`, `WILD_ROADS`, `WILD_RIVERS`, `WILD_STREAMS`, `WILD_PONDS`, `WILD_FORESTS`, `WILD_LAKES`, `WILD_DAM` w `data/wildlands.ts`; przystanki `ft_teznie`, `ft_puszcza`, `ft_jezioro_polnocne` w `data/world.ts`.
HudController, ProvinceMap i WorldLifeSites nadal rysują okrągłe `PROVINCE_LAKES` — świat używa już `WILD_LAKES`.

## Sprawdzone
- `tsc --noEmit`: w moich plikach czysto. Przy ostatnim uruchomieniu nie zgłosił nic w całym projekcie.
- Test w przeglądarce (nachylenia dróg; 51 punktów: miejsca, POI, skrytki, kontemplacje): żaden punkt nie jest w wodzie ani na stoku > 14°.
- Zrzuty: wszystkie miejsca z wcześniejszych rund; po zmianie drzew: leśniczówka, maszt, PGR, skansen, poligon.

## Problemy otwarte
- `zarzecka` 59,9° w (12599, -9690): koniec drogi wpada na podnóże masywu — do uzgodnienia z T2 (skrócić drogę albo obniżyć tam masyw).
- `borki` 80,1° w (-8222, 4652): uskok w południowej części, na terenie K; prawdopodobnie jego most lub rzeźba. Nie diagnozowałem.
- `klasztorna` 10,4° — w normie.
- Wrzos z bliska przypomina drobne kamienie; po ostatnim zmniejszeniu nie oglądany.

## NIE sprawdzone
- Przejazd autem i kolizje blokujące drogi (mierzone tylko nachylenie i woda).
- Widok z Góry Solnej na zachód (mój zrzut pokazał tylko plateau szczytu), widok z samolotu, daleki LOD/FarView.
- Działanie POI, skrytek, kontemplacji i szybkiej podróży w grze.
- Po relokacji: czy w pasie lotniska (z -9900…-9300) nic nie wystaje ponad drzewa (żadnego mojego miejsca tam nie ma).
- FPS nie mierzyłem (zgodnie z zasadami).
