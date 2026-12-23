# S — żywy świat (raport)

## Co i gdzie
- `src/engine/WorldLife.ts` — strumieniowanie, pule, ludzie, zwierzęta, ruch, odzywki, kolizje.
- `src/engine/WorldLifeSites.ts` — sceny w komórkach 250 m (miasto, plac, wsie, pola, las, jeziora, dolina, góra, pobocza, miejsca Wildlands).
- `src/engine/WorldLifeModels.ts` — zwierzęta (animacja w shaderze), rekwizyty, pojazdy spieczone z `Vehicles.ts`.
- `src/engine/WorldLifeYards.ts` — podwórka miasta: trawniki, ścieżki, szpalery, auta, śmietniki, piaskownice, działki, kwietniki (widoczne do ok. 1,5 km; bez budynków).
- `src/data/worldLife.ts` — ok. 70 odzywek + nocne.
- Podpięcie: `Engine.ts` (import, pole, create, 2× update, density, dispose, `dynAt()` zamiast `ambientLife.resolveDynamic` poza łodzią); `AudioEngine.playLife()`.
- Zapis: nic trwałego, `GameStore` bez zmian.

## Dane dla mapy
`WORLD_LIFE_POINTS` z `src/data/worldLife.ts` (targowiska, ognisko, wędkarze, przystanek). To kilka ręcznie wpisanych punktów, przybliżonych; nie sprawdzałem każdego z nich na miejscu.

## Sprawdzone w grze (tryb Eksploracji)
- `tsc --noEmit`: 0 błędów.
- Zrzuty obejrzane: śródmieście/plac, blokowisko, park Centralny (tylko przed), targ/handel (tylko przed), obwodnica, wieś, pola, las/polana, jezioro, dolina (Stary Przypław, Nowy Brzeg), góra (początek szlaku), łącznik, Wildlands (tężnie); dzień, noc, deszcz; lot ptaka przed/po.
- Hamowanie: auto z 13 m/s staje 4,5 m przed graczem. Kolizja z autem: działa (`push`).
- Audyt „w ścianie” w promieniu 85 m: 0 w sprawdzonych punktach (plac, Słoneczne, obwodnica, 2× Wildlands).

## Przed → po (12 pustych miejsc)
| Miejsce | Przed | Po (stan widziany) |
|---|---|---|
| Plac Wyborczy 6440,-2480 | goła płyta, 1 przechodzień | grupki, słupy, drzewka, stragany, ławki |
| Os. Słoneczne 2900,-3200 | pusta ziemia | trawniki, ścieżki, działki, ludzie, pies |
| Park Centralny | drzewa i latarnia | sceny dodane, BEZ zrzutu po |
| Strefa Handlowa 4200,-1650 | pusty parking | targ dodany, BEZ zrzutu po |
| Obwodnica 3000,2300 | pusta szosa | ciężarówki, auta, pobocze z drobiazgami |
| Kamionka | domy bez ludzi | mieszkańcy, płoty, bańki, dzieci |
| Pola 4000,6000 | goły łan | sceny co ok. 125 m, ptaki i motyle; z bliska nadal skromnie |
| Las/polana -3000,-6000 | same drzewa | zwierzęta, ludzie, ptaki; polana nadal wygląda dość pusto |
| Jezioro Solne | brzeg bez nikogo | wędkarz, ognisko z gitarą, pies, trzciny, świetliki |
| Łącznik 900,-1500 | pusto | auta, słupy, drobiazgi |
| Nowy Brzeg | pusty rynek | nowe sceny w dolinie + ruch z AmbientLife; na zrzucie mało moich ludzi |
| Góra Solna, szlak | nikogo | turyści, ławka, tablica, pies, kruki |

## NIE sprawdzone / braki
- Wydajność (żadnych pomiarów FPS), ustawienia niskie/średnie, dłuższa gra, przejazd własnym autem przez miasto, kinowe przeloty, wnętrza.
- Dźwięki: nie odsłuchane. Odzywki: dymek widziany, rotacja bez powtórek nie testowana.
- Nie obejrzane w akcji: zrywanie się gołębi, ucieczka zwierząt, wsiadanie do autobusu, czekanie na skrzyżowaniach, kombajn, rowerzyści, nietoperze, remont, patrol MO.
- Pojawianie się „na oczach”: zabezpieczone regułami (daleko/za plecami), nie testowane w ruchu.
- Zapalanie okien wieczorem i pranie na balkonach: NIE zrobione (budynki należą do innych agentów; sznury z praniem są na podwórkach).
- Zwierzęta nie mają kolizji (krowy można przenikać).
- `CityArchitecture`: sceny i podwórka korzystają z `cityFootprints`; po kolejnych zmianach M warto powtórzyć audyt w centrum i przemyśle. Drzewa z CapitalWorldBuilder nie są w obrysach, możliwe przenikanie z moimi.
- Wildlands: buildera jeszcze nie było; ludzie i zwierzęta w `WILD_PLACES`, rowery na drogach polnych, auta na `szosa` (wysokość teren+0,3). Po jego powstaniu trzeba to obejrzeć. W strefie Wildlands nie stawiam obiektów.

Pliki testowe: `~/.local/temporary/sol-kolizje/swiat/` (`a*` = przed, `lot_przed/lot_po`, pozostałe = po). Kopia Engine sprzed zmian: `swiat/Engine.pre.ts` (tylko do podglądu, inni też edytują Engine).
