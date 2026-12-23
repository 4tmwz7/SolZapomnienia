# M — architektura i układ Solnogrodu (raport końcowy)

## DLA AGENTÓW WorldLife* i mapy: obrysy budynków
```ts
import { cityFootprints } from './CityArchitecture';   // src/engine/CityArchitecture.ts
const rects = cityFootprints(cellX, cellZ);            // cellX = Math.floor(x / 250), cellZ = Math.floor(z / 250)
// ReadonlyArray<CityRect>: { x0, x1, z0, z1, ux?, uz?, hx?, hz? }
```
- `x0..z1` to obwiednia w metrach świata. Gdy są `ux,uz,hx,hz`, bryła jest **obrócona**: środek = środek obwiedni, oś lokalna X = (ux,uz), oś Z = prostopadła, `hx,hz` = półwymiary.
- Wynik obejmuje też bryły z sąsiednich komórek (3×3), które zahaczają o zapytaną.
- Wszystko, co stoi na gruncie i ma kolizję; bez punktów usług z CapitalWorldBuilder.
- Ulice nie tworzą już siatki co 250 m (stary opis nieaktualny). Jezdnie bierz z `CITY_STREETS`; komórka 250 m to tylko jednostka strumieniowania.

## Co i gdzie
- `src/data/cityStreets.ts` (nowy, bez THREE): organiczny układ miasta. Owalna starówka z rynkiem i plantami, promieniste aleje, dwie niepełne obwodnice, pierścień, łukowate osiedla, rzeka Słonka z wyspą i bulwarami, kolej, place i ronda, parki, zielone kliny. 428 ulic.
  Eksporty: `CITY_OUTLINE, CITY_RING, CITY_RING_WIDTH, CITY_STREETS, CITY_RIVER, CITY_RAIL, CITY_SQUARES, CITY_LANDMARKS (14), CITY_KEEPS, CITY_AREAS, CITY_SUBURB_NAME, cityAreaAt, inCity, nearestStreet, streetLinks, pointInCityPoly`.
- `CityTypes.ts`: 66 typów budynków (w mieście użyte 64; `willaKostka` i `kladka` nie).
- `CityPlan.ts`: deterministyczny plan (pierzeje wzdłuż ulic, ścięte narożniki, obrócone kolizje, przedmieścia z osadami, różne zabudowy osiedli).
- `CityArchitecture.ts` (budowa w porcjach czasu, 3 LOD, scalanie, nocne poświaty witryn) i `CityStreetsMesh.ts` (jezdnie, chodniki, ronda, tory, rzeka).
- `WorldLifeYards.ts`: organiczne podwórka zamiast kratki.
- Drobne zmiany w plikach wspólnych:
  - `CapitalWorldBuilder.ts`: tereny, nazwy dzielnic, latarnie i drogowskazy przy nowych ulicach, rzeka z mostami i kolizją, parki. `CITY_CANAL` jest teraz pusty; `CAPITAL_RING`, `CITY_DISTRICTS`, `CITY_PLAZA` zostały.
  - `Collision.ts`: obrócone `LiveBox`.
  - `FarView.ts` (kolory dzielnic z daleka), `Engine.ts` (noc i jakość dla miasta).

## Jak sprawdzone
- `npx tsc --noEmit -p .` — 0 błędów.
- Test automatyczny `miasto/test/t.ts` po ostatniej zmianie:
  - 134 punkty fabuły i usług: 0 w ścianie, 0 na jezdni, 0 bez dojścia;
  - 428 ulic, 173 871 próbek: 0 zablokowanych;
  - graf ulic spójny.
- Plan globalny 0,8–1,9 s w node (zależnie od obciążenia maszyny). Wypełnienie wszystkich komórek 6–12 s, w grze robione leniwie.
- W uruchomionej grze obejrzane (`miasto/s_*.jpg`, `t_*.jpg`): aleja nocą, bulwar nocą, osiedle nocą, centrum, handel i przemysł w dzień. Wcześniej w trakcie pracy: starówka w dzień i nocą, przedmieścia, widok z góry z 2600 m (bez mgły) — żadnego kwadratu ani kratki.
- Ostatnie poprawki: dachy pawilonów (cienkie płaty wyglądały jak latające trójkąty) i usunięcie powtarzających się wież ciśnień w przemyśle. Obie obejrzane w `t_v_han.jpg` i `t_v_ind.jpg`.

### renderer.info (bez pomiarów FPS)
| widok | wywołania | trójkąty |
|---|---|---|
| old_s | 285 | 3,88 mln |
| center_t | 323 | 4,51 mln |
| slon_s | 257 | 3,48 mln |
| han_t | 361 | 4,80 mln |
| pano_s | 358 | 4,46 mln |

„Przed” mam tylko dla old_s: 280 wywołań, 3,61 mln. Po zmianie układu współrzędne widoków pokazują inne otoczenie niż wcześniej, więc to porównanie jest tylko orientacyjne.

## Nie sprawdzone / nie zrobione
- **Niezrobione:** punkt 7 z M2 — wsie poza miastem nadal stoją wzdłuż prostych dróg (`PROVINCE_VILLAGES` bez zmian).
- Nie chodziłem ani nie jeździłem po mieście w grze; przejezdność i kolizje potwierdza tylko test.
- Nie oglądane: parki z poziomu ziemi (staw, mostek), poszczególne landmarki, estakada, tory, mosty, przełączanie LOD w ruchu, widoki z 7000 m po poprawce mgły, trawniki podwórek z góry po ostatniej poprawce.
- Aleja i bulwar nocą są dość ciemne (rzadkie latarnie).
- Ruch aut i pieszych po nowych ulicach należy do agenta R; nie sprawdzałem go.

## Dla mapy (nie dotykałem `ProvinceMap.ts`)
- Rysować z `cityStreets.ts`: `CITY_OUTLINE`, `CITY_STREETS` (szerokość wg `kind`/`width`), `CITY_RIVER`, `CITY_AREAS`, `CITY_RAIL`, `CITY_SQUARES`, `CITY_LANDMARKS`.
- Jeśli mapa nadal rysuje stary prostokąt obwodnicy lub kanał, trzeba to zastąpić. Stan `ProvinceMap.ts` po pracy innych agentów nie był sprawdzany.

## „Szara kopuła” na v_wide
To sfera nieba wyśrodkowana na graczu. Kamera zrzutowa była poza nią, więc to artefakt zrzutu, nie błąd gry. Do zdjęć z lotu ptaka trzeba ukryć niebo i zablokować mgłę (`miasto/air.js`, `air2.js`).

---

## Runda 2: przestrzeń między budynkami, drogi zamiejskie, przycięcia

### Co i gdzie
- `CityGround.ts` (nowy): grunt liczony w shaderze terenu, bez dodatkowych wywołań. Trawa z gołymi łatami (bloki, domki), bruk (starówka), płyty i parkingi z liniami (centrum, handel), żużel, beton, plamy i chwasty (przemysł). Granice dzielnic rozmyte szumem.
  - `CapitalWorldBuilder.ts`: jedna linia i import (`patchCityGround`).
- `WorldLifeYards.ts`: zielone owale usunięte. Doszły: ścieżki od bloków do chodnika, drzewa z `landTrees` (szpalery, kępy, jabłonie), żywopłoty, ogródki, trzepaki, pranie, ławki, piaskownice, śmietniki, słupy, budki, stragany z kolejką, auta na wymalowanych parkingach (do 700 m). Drobiazgi mają kolizje.
- Brązowa płaszczyzna na `x_old`: to nie błąd gry. Stary punkt zrzutu `old_s` po nowym układzie leży wewnątrz kamienicy (sprawdzone obrysami).
- `CityPlan.ts`: budynki omijają `WILD_ROADS` i `MASSIF_ROADS` (pół jezdni + 4 m).
- `CityArchitecture.ts`: chunki, detale i sylwetka budują się po jednym budynku w budżecie 4 ms na klatkę, najbliższe najpierw. `WorldLifeYards.ts` ma budżet 3 ms. Po teleporcie najbliższe otoczenie nadal powstaje od razu.

### Sprawdzone
- `tsc --noEmit`: 0 błędów.
- `miasto/test/roads.ts`: 34 drogi, 83 075 próbek, żaden obrys `cityFootprints` nie dotyka jezdni.
- `miasto/test/t.ts`: 134 punkty (0 w ścianie, 0 na jezdni, 0 bez dojścia), 428 ulic bez przeszkód, graf spójny.
- W node: planowanie komórki mediana 0,9 ms, p99 4,5 ms, maks. 19 ms; jednorazowy plan globalny 0,2–0,4 s (przy obciążeniu wcześniej do 1,9 s).
- Zrzuty obejrzane (`miasto/r_*.jpg`): `v_sub`, `v_est`, `v_ind`, `v_old`, `v_old_n`, `y_est`, `y_han`, `z_stall`.

| widok | wywołania (runda 1 → 2) | trójkąty, mln |
|---|---|---|
| old_s | 285 → 302 | 3,88 → 4,34 |
| center_t | 323 → 324 | 4,51 → 4,63 |
| slon_s | 257 → 267 | 3,48 → 3,64 |
| han_t | 361 → 365 | 4,80 → 5,11 |
| pano_s | 358 → 343 | 4,46 → 4,40 |

### Nie sprawdzone
- Czy zniknęły klatki po ok. 1,1 s: nie zmierzyłem tego w grze. Pojedyncze kroki, których nie da się podzielić (plan globalny przy starcie, scalenie siatki kafla), mogą nadal trwać dłużej niż 4 ms.
- Jazda przez miasto z dużą prędkością (czy nie widać dziur), kolizje nowych drobiazgów w grze, FPS.
- Kolizje drzew, ławek itd. nie wchodzą do `cityFootprints`, więc ruch agenta R ich nie zna (stoją poza jezdnią i chodnikiem).
- Starówka przy wąskich uliczkach: na ulicy nadal mało sprzętów (stragany i ławki są na placach i w podwórkach).
