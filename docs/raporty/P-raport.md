# Raport P: morze, kurort „Słone Piaski”, przechodnie

## Co i gdzie
- `src/engine/SeaBuilder.ts`: wybrzeże x≈-10700 (faliste, proste przy molo), morze po horyzont, stały poziom `SEA_Y=6`, plaża, wydmy, opadające dno, shader wody (fale, piana, płycizna, odbicie nieba, noc, mgła), Droga Nadmorska, `SEA_MAP`.
- `src/engine/ResortBuilder.ts`: promenada, molo z kawiarenką, stragany, kosze, parawany, leżaki, parasole, wypożyczalnia, ratownicy, siatkówka, plac zabaw, domki, DW „Mewa”, parking, latarnia, łódki, mewy, kolizje.
- `src/engine/ResortLife.ts`: ok. 180 ludzi, noc i deszcz, gracz pływający / w kajaku / na rowerze wodnym, interakcje [E] (gofry, lody, zapiekanka, ryba, kajak, rower, leżak, rozmowy, latarnia).
- `src/systems/SeaAudio.ts`: fale, gwar, mewy, plusk.
- `src/engine/models/CrowdKit.ts`: instancjonowani ludzie; na plaży i zamiast „pudełek” w Solnogrodzie.

## Edycje w plikach wspólnych (małe)
- `Engine.ts`: poziom wody morza, pływanie, łodzie, granica zachodnia ok. -14800, auta stają w wodzie, pokład mola (też przy teleporcie i wczytaniu), interakcje.
- `main.ts` (`case 'resort'`), `types/game.ts` (kind `'resort'`), `data/world.ts` (`ft_kurort`), `SceneBuilder.ts` (panorama i rzeka poza morzem), `Shaders.ts` (eksport 3 stałych), `AudioEngine.ts` (`getSfxBus`), `FarView.ts` (cudzy plik: kolory i wysokość morza).
- `CapitalWorldBuilder.ts`: wysokość plaży, Droga Nadmorska ze znakami, kolory piasku, wydmy, przechodnie.
- Zapisy gry: bez zmian (nic trwałego nie doszło).

## Dane dla mapy
- `import { SEA_MAP } from 'src/engine/SeaBuilder'`: `coast`, `promenade`, `pier`, `road`, `label` (-10560, 2400), `name`, `seaLabel` (-12200, 0).
- Szybka podróż: `ft_kurort` (-10430, 2420).
- Przeniesione: `cabin_12` → (-9800, 4200) (w `capitalStory.ts` i `CapitalWorldBuilder.ts`), Solny Dół → (-9900, -7200), Wielka Toń x=-9200, Trzcinowe x=-9500, Leśne x=-9300.

## Sprawdzone w grze
- Zrzuty w `plaza/`: plaża w dzień, o zmierzchu, w nocy, z góry i z poziomu oczu, deszcz (plaża pusta), molo, latarnia, przechodnie w Solnogrodzie (`g3.png`).
- Klawiaturą: wejście do morza, pływanie i wyjście; chodzenie po molo (barierki trzymają); kajak; rower wodny (wypożyczenie; po poprawce oparcia rowerzystę widać).
- Gofr, leżak z myślą bohatera, rozmowa z rybakiem, teleport na przystanek kurortu.
- Maluch staje na płyciźnie.
- Żaden trop Fabuły III nie leży pod wodą (przegląd pozycji w `capitalStory.ts`).

## Niesprawdzone / uwagi
- **`tsc` ma 1 błąd w cudzym pliku:** `src/engine/CapitalInteriors.ts(1614,70): Cannot find name 'concreteTexture'`. W moich plikach 0 błędów.
- Próg zatrzymania auta zmieniłem z 0,5 na 0,32 m po teście jazdy i nie przejechałem go ponownie.
- Dźwięku nie odsłuchałem.
- Nie sprawdzałem: szybkiej podróży przez menu mapy, całej długości Drogi Nadmorskiej, pozostałych straganów i rozmów.
- Żadnych pomiarów FPS. `dist/` i zip nietknięte.
