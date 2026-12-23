# K-raport — krajobraz województwa

## Wspólny zestaw drzew (dla całego świata)
`src/engine/landTrees.ts`: te same drzewa z trzema poziomami szczegółu (pełne / sylwetki z liści / kępy).

```ts
import { treeKit } from './landTrees';
const kit = treeKit();                       // współdzielony, budowany raz
const las = kit.cluster([{ x, y, z, s: 1, kind: 'sosna' }]); // y = wysokość gruntu
scene.add(las.group);
las.update(playerX, playerZ);                // pełne drzewa tylko blisko
las.dispose();
```
Gatunki: `swierk, sosna, brzoza, lipa, dab, topola, wierzba, jablon`. Kafel klastra do ok. 300 m.
Nie dodaje kolizji. **Nie podłączyłem go do WildlandsBuilder** (pliki agenta D), a `cluster()` nie był uruchomiony w grze (sprawdzone tylko typy).

## Zrobione
- Dane: `src/data/landscape.ts`. Silnik: `landTerrain.ts`, `LandscapeBuilder.ts`, `landTrees.ts`.
- Pagórki, rzeka Kłosówka (mosty), 9 strumieni, 36 stawów (w tym ppoż.), rowy, lasy z podszytem, zagajniki, aleje, runo i łany.
- Lotnisko: lasy i wzgórza wokół, osiedle, ROD „Śmigło”, plamy, wózki, cysterna, beczki na płycie.
- Obwodnica: aleje po `CITY_RING`, kliny zieleni poza `inCity` z lasami.
- Pola: nieregularny obrys (zatoki + płaty zachodnie i południowe), pasy zadrzewień i kępy śródpolne.
- Korony lipy, dębu, topoli i wierzby przerobione (jajowata lipa, wąska topola, gęsta głowa wierzby).
- Panorama (`FarView.ts`): pola, woda, lasy; w otwartym kraju widoczna także z ziemi.
- Droga `borki` przy Kłosówce (-8222, 4652): uskok usunięty nasypem przy moście (poprawka w `landTerrain.ts`, `wildlands.ts` bez zmian). Profil co 1 m: brak skoków > 0,6 m.

## Edycje we wspólnych plikach
- `CapitalWorldBuilder.ts`: haki terenu i roślin, `configureLand` (drogi z `cityStreets`), pola tylko tam, gdzie `plotAt(..).inside`, usunięta stara pętla drzew/krzaków/skał.
- `Engine.ts`: jedna linia (`updateFarFromGround` w otwartym świecie).
- `SceneBuilder.ts`, `ProceduralTextures.ts`: tylko dodane `export`.

## Dane dla mapy (`data/landscape.ts`)
`LAND_WOODS, LAND_HILLS, LAND_RIVER, LAND_STREAMS, LAND_PONDS, LAND_AVENUES, LAND_DITCHES, LAND_SHRINES, LAND_HOUSES, LAND_ALLOTMENTS, LAND_FARM_OUTLINES, cropAt(x,z), CROP_KINDS, CROP_COLORS`.

## Sprawdzenie
- `npx tsc --noEmit`: 0 błędów.
- Zrzuty w `krajobraz/`: `m1–m5.jpg` (lotnisko 4 strony, aleja, staw, pola, wsie, wschód, okolice doliny, ogródki, wybrzeże, rzeka). Ostatni zestaw (`m5`) po wszystkich zmianach.
- Test punktów (POI, echa, artefakty, NPC, skrytki itp.): 557 punktów, 39 na moim terenie, woda: 0, stok > 14°: 1 (`echo_mine_grodz`, -1410/-3706, 15°; w kole chronionym moja rzeźba jest zerowa, więc to teren bazowy — wniosek z kodu).
- Draw calls / trójkąty, z krajobrazem vs po ukryciu grup `landscape*` i `far-view` (to przybliżenie, **nie** build sprzed zmian):

| miejsce | z | bez |
|---|---|---|
| płyta (4330,-9440) | 180 / 2,10 mln | 144 / 1,99 mln |
| aleja (4500,-8000) | 249 / 2,71 mln | 182 / 2,30 mln |
| pola (5000,3000) | 448 / 3,37 mln | 359 / 3,18 mln |
| rzeka/pola (7450,5500) | 208 / 2,51 mln | 136 / 2,41 mln |

## Nie sprawdzono / słabe strony
- FPS (zgodnie z zasadami). Pierwsze zbudowanie panoramy liczy teksturę i lasy naraz — możliwe przycięcie ok. sekundy, niezmierzone.
- Widok z samolotu i ze szczytu (próba zrzutu się nie udała).
- Test dróg, wejść i kabin pod kątem wody/stoku/drzew: drogi nietestowane; kolizji drzew z punktami nie mierzyłem (wynika tylko z reguł `nearKeep`).
- Mosty nie obejrzane z bliska po wydłużeniu; inne przeprawy przez Kłosówkę bez próby profilu. Mosty powstają tylko dla dróg z `ROAD_LINES`.
- Warzywa w ogródkach działkowych są kanciaste.
- Rzepak rośnie kępami z prześwitami. Woda pod niskim kątem jest dość mleczna.
- Po ostatnich zmianach nie oglądałem ponownie: stawów, osiedla, ROD, wschodu i wsi.
- W moim buildzie testowym `vite.config.mjs` miał zabezpieczenie na niedokończone `plan.roads/plan.rail` (agent M); teraz tsc przechodzi.
