# Raport: realistyczniejsze modele ludzi i pojazdów („Sól Zapomnienia”)

## Co zmieniono
- **Nowe moduły proceduralne w `src/engine/models/`**:
  - `src/engine/models/MeshKit.ts` — wspólny lofter przekrojów (`loftClosed`/`loftOpen` z wygładzonymi normalnymi i selektywnymi ostrymi przetłoczeniami `creaseCols`), kolorowanie wierzchołków (AO, brud, rdza), scalanie geometrii po materiałach oraz obsługa wag kości dla `SkinnedMesh`.
  - `src/engine/models/People.ts` — realistyczne postacie dorosłe (~7,5 głowy, 1,68–1,85 m):
    - 13-kościowy `SkinnedMesh` (`body`, `torso`, `head`, `legL/R`, `kneeL/R`, `footL/R`, `armL/R`, `elbowL/R`) = **1 draw call** (2 z latarnią) zamiast 5+ osobnymi bryłami; prosty LOD (~220 trójkątów bez skinningu) powyżej 60 m.
    - Rzeźbiona głowa (oczodoły, nos, łuk brwiowy, kości policzkowe, żuchwa, neutralne usta bez uśmiechu, uszy, dopasowane włosy, wąsy/broda/zarost, okulary, typy wieku i płci).
    - Ubrania z grubością rantu i harmonicznymi fałdami: płaszcze z połami i kołnierzem z klapami, kurtki, spódnice, spodnie z kantem, fartuchy, chusty, kapelusze/kaszkiety/berety/hełmy/czapki MO i wojskowe, dłonie z kciukiem, buty z podeszwą i obcasem.
    - Gracz: normalne proporcje ciała z zachowaniem rozpoznawalnego kapelusza fedora, szalika z końcami, peleryny/poncho, torby i mosiężnej latarni w prawej dłoni.
    - Animacja chodu (`walkPhaseStep`, `animatePersonWalk`): ugięcie kolan i łokci, płaskie stawianie stopy bez ślizgania (synchronizacja fazy z prędkością po ziemi), lekki przeciwskręt tułowia.
  - `src/engine/models/Vehicles.ts` — wszystkie pojazdy PRL w prawdziwych wymiarach (przód = +Z, środek w (0,0), koła na y = 0):
    - **Autosan H9-21** (10,0×2,50×2,90 m), **Fiat 125p** (4,23×1,61×1,44 m, wersja cywilna i TAXI), **Fiat 126p Maluch** (3,05×1,38×1,34 m), **FSO Polonez** (4,27×1,65×1,38 m), **Wołga GAZ-24 VIP TAXI** (4,74×1,80×1,49 m), **Żuk A-06** (4,48×1,76×2,10 m), **Nysa 522 MO** (4,51×1,79×1,99 m), **Star 266** (6,80×2,50×2,64 m), **Jelcz 315** (z workami soli), **Ursus C-360**, **WSK-125** (1,98 m, szprychowe koła, skrętny widelec) oraz **łódź rybacka**.
    - Obłe loftowane nadwozia z wyciętymi wnękami nadkoli, szczelinami drzwi i maski, listwami, zderzakami, atrapami, reflektorami (paraboliczny odbłyśnik + wkład + szkło), lampami tylnymi, lusterkami, wycieraczkami, tablicami i gumowymi ramkami okien.
    - Półprzezroczyste szyby z widocznym wnętrzem (fotele, deska rozdzielcza, kierownica po lewej stronie +X, prosta sylwetka kierowcy w autach w ruchu).
    - Koła scalone do 1 draw calla każde (profilowana opona, wgłębiona felga z 8 otworami i śrubami, dekiel), skręcane przednie (`frontPivots`), lakier z `clearcoat` oraz brud przy progach/nadkolach i rdza w kolorach wierzchołków.
    - Prosty LOD (> 60 m, 1 draw call ~200–350 trójkątów).
- **Punktowe podmiany w silniku** (bez naruszania tras, kolizji, logiki ruchu, `Collision.ts`, shaderów ani UI; kopie zapasowe w `~/.local/temporary/sol-kolizje/neon/backup/`):
  - `src/engine/AmbientLife.ts`: podmiana `buildPerson` i generatorów pojazdów na `People.ts`/`Vehicles.ts`, zachowanie `headlightMat`/`taillightMat`/`lanternMat`/`policeBlueMat` oraz `footprint()`, dodanie skrętu przednich kół, kroku bez ślizgania i przełączania LOD > 60 m.
  - `src/engine/SceneBuilder.ts`: podmiana `addFigure` (gracz + 7 zewnętrznych NPC fabularnych) z zachowaniem `userData.dynamic`, cieni, wahadła latarni i `playerLanternLight`, synchronizacja kroku i LOD NPC.
  - `src/engine/Engine.ts`: podmiana `buildVehicleModel` (5 pojazdów Garażu PRL), `buildInteriorAvatar` (gracz we wnętrzach i na drezynie) oraz `makeNpcMarker` (NPC we wnętrzach).

## Wydajność: draw calle i trójkąty (przed / po)

### Pojedyncze modele (zbliżenie, pełny LOD)
| Kategoria | Budżet z briefu | Po zmianie (wysoki LOD) | Po zmianie (LOD > 60 m) |
|---|---|---|---|
| Postać (przechodzień / NPC) | ≤ 8 DC, ≤ 9 000 tris | **1 DC** (2 z latarnią), **4 698–6 224 tris** | **1 DC**, ~220 tris |
| Osobówki (125p, Maluch, Polonez, Wołga) | ≤ 8 DC + koła, ≤ 25 000 tris | **6–7 DC + 4 koła** (10–11 DC), **10 872–13 044 tris** | **1 DC**, ~280 tris |
| Dostawcze / autobus (Żuk, Nysa, Autosan) | ≤ 8 DC + koła, ≤ 25 000 tris | **6–8 DC + 4 koła** (10–12 DC), **11 272–11 926 tris** | **1 DC**, ~300 tris |
| Ciężarówki / ciągnik (Star, Jelcz, Ursus) | ≤ 8 DC + koła, ≤ 25 000 tris | **6 DC + 4–6 kół** (10–12 DC), **12 002–18 436 tris** | **1 DC**, ~320 tris |
| WSK-125 / Łódź rybacka | ≤ 8 DC + koła, ≤ 25 000 tris | WSK: 9+2 DC (4 336 tris) / Łódź: **4 DC** (5 332 tris) | **1 DC**, ~220 tris |

### Cały system `AmbientLifeSystem` (26 przechodniów + 5 przewodników + 14 aut w ruchu + 14 zaparkowanych)
- **Wszystkie modele w wysokim detalu**:
  - Przed: **425 DC**, **306 172 tris**
  - Po: **322 DC (-24%)**, **501 666 tris**
- **W grze (Nowy Brzeg, zasięg 460 m + LOD > 60 m)**:
  - Przed: **314 DC**, **210 116 tris**
  - Po: **164 DC (-48%)**, **200 710 tris (-4,5%)**
- **Cała scena z kamerą gry (`street_spawn.png` / `street_nowybrzeg.png`)**: 749 DC / 1,02M tris (Stary Przypław) oraz 622 DC / 0,96M tris (Nowy Brzeg) vs referencyjne `g_off.png` (778 DC / 2,11M tris).

## Weryfikacja i rundy poprawek
Przeprowadzono **3 pełne rundy renderów** w `chromium_headless_shell-1248` i 2 rundy poprawek wizualnych:
- Runda 1 → 2: usunięcie odstających kul barków i przebijania miednicy pod kurtkami; rzeźbiony czepek włosów zamiast prostokątnej grzywki; wycięcie dekoltu V-neck pod koszulę/krawat; poszerzenie cholewek butów; naprawa orientacji parabolicznych odbłyśników reflektorów (`rx = π/2`); zamiana pełnych czarnych teł za szybami na otwarte 4-listwowe uszczelki (widoczny kierowca i wnętrze przez przednią szybę); naprawa odwróconych normalnych plandeki Stara 266 i górnej zabudowy Żuka; szprychowe wąskie koła i malowany w wierzchołkach pasek na baku WSK-125; scalenie każdego koła do 1 draw calla.
- Runda 2 → 3 (final): płynnie wszyta główka rękawa bez ostrych krawędzi barków, poprawiona peleryna gracza i zarost, ostry niebieski pas Nysy MO, scalenie bocznych napisów `MILICJA`/`PKS` do 1 draw calla, łukowe pasy na plandece Stara 266, cofnięcie wręg i ławek w łodzi rybackiej (zero przebijania przez poszycie).
- `npm run build` (`tsc --noEmit && vite build`): **0 błędów**.

## Ścieżki zrzutów (`~/.local/temporary/sol-kolizje/neon/`)
- Postacie (10 typów, przód 3/4, bok, krok w ruchu, zbliżenia twarzy):
  - `~/.local/temporary/sol-kolizje/neon/final_people_all.png`
  - `~/.local/temporary/sol-kolizje/neon/final_people_side_walk.png`
  - `~/.local/temporary/sol-kolizje/neon/final_people_faces.png`
- Pojazdy (3/4 przód i 3/4 tył dla każdego modelu):
  - `~/.local/temporary/sol-kolizje/neon/final_veh_cars.png` (Fiat 125p, 125p TAXI, Maluch 126p, Polonez 1500)
  - `~/.local/temporary/sol-kolizje/neon/final_veh_vip.png` (Wołga GAZ-24 VIP TAXI, WSK-125, Żuk A-06, Nysa 522 MO)
  - `~/.local/temporary/sol-kolizje/neon/final_veh_heavy.png` (Autosan H9-21, Star 266, Jelcz 315, Ursus C-360)
  - `~/.local/temporary/sol-kolizje/neon/final_veh_boat.png` (Łódź rybacka)
- Sceny uliczne z wysokości kamery gry:
  - `~/.local/temporary/sol-kolizje/neon/street_spawn.png` (Stary Przypław: gracz z latarnią, Autosan PKS, NPC)
  - `~/.local/temporary/sol-kolizje/neon/street_nowybrzeg.png` (Nowy Brzeg: ulica z graczem, Maluchem i przechodniem)

## Czego nie zrobiono / uwagi
- Nie zmieniano oddzielnej łodzi przewoźnika gracza (`buildBoatModel` w `Engine.ts`, używanej przy pływaniu graczem) ani modeli przeciwników bojowych — nie były wymienione w briefie.
- WSK-125 ma 9 draw calli na korpus+skrętny widelec (5 nadwozie + 4 skrętny widelec) + 2 koła (łącznie 11 DC, 4 336 tris) — w grze jest co najwyżej 1 egzemplarz naraz (pojazd gracza).


---

## Runda 2 (poprawki po odbiorze wizualnym)

Edytowano wyłącznie `src/engine/models/People.ts` oraz `src/engine/models/Vehicles.ts` (bez zmian w `AmbientLife.ts`, `SceneBuilder.ts`, `Engine.ts`, `MeshKit.ts` oraz bez zmian w eksportowanych sygnaturach, nazwach materiałów i `userData`). Końcowy `npx tsc --noEmit`: **0 błędów** (`npm run build` nie uruchamiano zgodnie z poleceniem).

### Budżety po Rundzie 2
- **Ludzie** (10 wariantów): **1 DC** (Gracz: **2 DC** z latarnią), **5 712–7 584 tris** (limit ≤ 9 000 tris; Gracz 7 584, Ekspedientka 6 780, Rybak 6 576, Milicjant 6 534, Listonosz 6 502, Wartownik 6 382, Emerytka 6 228, Pielęgniarka 6 228, Technik 5 944, Kierowca 5 712).
- **Pojazdy**: 10–12 DC (6–8 DC + koła), **4 336–18 436 tris** (limit ≤ 25 000 tris); zaakceptowane po pierwszym renderze `v2_veh_*`.

### Rozliczenie punktów 1–13

#### Ludzie
1. **Szalik gracza (plecy i pierś)** — **ZROBIONE**. Zastąpiono płaski prostokąt dwuwarstwowym, prążkowanym zwojem wokół szyi oraz loftowanymi końcami z realną grubością, zwężeniem, falami fałd i 7 zwisającymi frędzlami po obu stronach, próbkowanymi dokładnie po funkcji krzywizny peleryny (`sampleCapeZ`) bez lewitowania. Dodatkowo zaokrąglono linię barków peleryny i schowano pasek torby pod peleryną (usunięto czarny trójkąt przebijający pierś gracza).
2. **Barki i połączenie rękaw–tułów** — **ZROBIONE**. Główną przyczyną czarnych plam na górze rękawów była malejąca kolejność pierścieni `Y` w `sleevePts` (odwrócone normalne). Odwrócono loft rękawa do rosnącego `Y`, uformowano płynny spad ramienia z zaokrągloną główką deltoidu zachodzącą na linię obojczyka oraz dodano strefowe mieszanie wag kości `armChainSkin` (`B_TORSO` ↔ `B_ARM`).
3. **Kołnierz i klapy** — **ZROBIONE**. Zbudowano zamknięty, objętościowy kołnierz 3D przylegający do szyi i opadający na kark oraz wyprofilowane, zamknięte klapy 3D ułożone po krzywiźnie klatki piersiowej. W poprawce końcowej rozdzielono warstwy dekoltu po wypukłości klatki (głębsze wcięcie V w marynarce < zamknięty klin koszuli < wielosegmentowy zakrzywiony krawat z węzłem < klapy +13 mm), co wyeliminowało rozpadanie się krawata milicjanta, przewężenie krawata listonosza i postrzępione brzegi koszuli.
4. **Twarze, oczy, usta, płeć/wiek, broda gracza** — **ZROBIONE**. Naprawiono odwrócone normalne nosa (rosnące `Y`) i dodano skrzydełka; zaokrąglono żuchwę i zmiękczono policzki (zwłaszcza u kobiet); zróżnicowano proporcje płci/wieku oraz kobiece fryzury (kok i fale u pielęgniarki, półdługi bob u ekspedientki); zastąpiono „dwubąblową” górną wargę gładkim łukiem obu warg. W poprawce końcowej skorygowano oczy: przygaszona twardówka (`0xc2bbb0`), większa kolorowa tęczówka, górna powieka przykrywająca ~1/4 tęczówki, dolna dotykająca jej krawędzi (spokojne spojrzenie bez wytrzeszczu). Broda gracza została przebudowana jako gładki, przylegający do żuchwy loft połączony z wąsami (bez poszarpanej krawędzi).
5. **Zróżnicowanie ubioru PRL (koniec mundurkowego schematu)** — **ZROBIONE**. Wprowadzono 6 stylów (`player_cloak`, `uniform`, `smock`, `work_sweater`, `closed_coat`, `formal_coat`). Rybak, kierowca i technik noszą rozpiętą kurtkę roboczą / kufajkę na grubym wełnianym golfie (bez krawata i bez ciężkiego pasa z klamrą); emerytka i ekspedientka mają zapięte wysoko płaszcze z apaszką/chustą; pielęgniarka biały kitel z fartuchem; krawat zachowano wyłącznie w mundurach (milicjant, wartownik) i u listonosza.
6. **Pielęgniarka (czepek, fartuch) i chusta emerytki** — **ZROBIONE**. Czepek pielęgniarki osadzono bezpośrednio po łuku czaszki na włosach; fartuch wykonano jako osobną, zamkniętą 3D powłokę z prostym dołem, odsuniętą o 11–18 mm od powierzchni płaszcza i spódnicy (`sampleOuterBody`, bez guzików przebijających pierś), z wieloodcinkowymi szelkami przylegającymi po krzywiźnie barków (bez odstających „rożków”). Chustę emerytki zagęszczono do 24 kolumn z miękkim cosinusowym wycięciem twarzy i układającymi się końcami.
7. **Czarne trójkąty przy kieszeniach i biodrach** — **ZROBIONE**. Kieszenie przebudowano na zamknięte 3D listwy z poprawnymi zewnętrznymi normalnymi, a dodatkowo zidentyfikowano i usunięto drugie źródło czarnych trójkątów (szczególnie w chodzie i u rybaka/kierowcy/technika): górne pierścienie ud (`legProf` na `y = 0,77..0,90`) były szersze niż kurtka i przebijały jej bok przy zamachu nogi. Zwężono górę uda pod połą i zwiększono podążanie poły w `coatSkirtSkin`, całkowicie usuwając plamy zarówno w staniu, jak i w ruchu.
8. **Chód: pionowe wiszenie wiadra i siatki** — **ZROBIONE**. Dodano 14. kość `B_PROP_R` zakotwiczoną w uchwycie prawej dłoni, przypięto do niej wiszące rekwizyty (`wiadro`, `siatka`, `teczka`, `latarnia`) i w `animatePersonWalk` / `animatePersonIdle` skompensowano obrót ramienia/łokcia + dodano delikatne wahnięcie wahadłowe (`±5°`).

#### Pojazdy (zaakceptowane po renderze `v2_veh_*`)
9. **Lewitujące linie obrysu maski/klapy (Fiat/Taxi/Maluch/Polonez/Wołga)** — **ZROBIONE**. Zastąpiono poziome paski prętami `hoodSeam`/`trunkSeam` leżącymi dokładnie po nachylonej powierzchni maski i klapy.
10. **Puste otwory zamiast szyb bocznych** — **ZROBIONE**. Naprawiono odwrócony winding bocznych szyb (`flip: s > 0` w `addSedanGreenhouse`, `buildVanData`, `buildAutosanData`) oraz podniesiono czytelność i połysk szkła (`color: 0x263c46`, `opacity: 0.54`, `clearcoat: 1.0`, `DoubleSide`).
11. **Nysa 522 MO: krzywe słupki i odstający dach** — **ZROBIONE**. Słupki okienne są ściśle równoległe, a górna belka ścian bocznych dochodzi bez szczeliny do sklepienia dachu.
12. **Żuk A-06: czarny pas i przepalony odblask na boku** — **ZROBIONE**. Dodano pośredni pierścień bocznej ściany i ostre krawędzie `creaseCols` na przetłoczeniach dachu i boku `cargoRings`, eliminując uśrednianie normalnych.
13. **Maluch 126p: proporcje 2-drzwiowe i wysokość 1,34 m** — **ZROBIONE**. Skrócono i ścięto tył (`c1: -0.96, c0: -1.30`), zastosowano 1 parę drzwi (`doorZs: [-0.38, 0.54]`) i wysokość dachu 1,34 m (1,51 m na zrzucie `v2_veh_cars.png` wynika wyłącznie z koguta TAXI na dachu wersji testowej).

### Zrzuty kontrolne Rundy 2 (`~/.local/temporary/sol-kolizje/neon/`)
- `~/.local/temporary/sol-kolizje/neon/v2_people_all.png`
- `~/.local/temporary/sol-kolizje/neon/v2_people_side_walk.png`
- `~/.local/temporary/sol-kolizje/neon/v2_people_faces.png`
- `~/.local/temporary/sol-kolizje/neon/v2_people_back_shoulders.png` (nowe zbliżenie pleców gracza i barków/kołnierzy)
- `~/.local/temporary/sol-kolizje/neon/v2_veh_cars.png`
- `~/.local/temporary/sol-kolizje/neon/v2_veh_vip.png`
- `~/.local/temporary/sol-kolizje/neon/v2_veh_heavy.png`
- `~/.local/temporary/sol-kolizje/neon/v2_veh_boat.png`

### Uczciwa ocena — co nadal odbiega od pełnego realizmu
- **Skóra i twarze w dużym zbliżeniu**: przy braku tekstur UV (wyłącznie kolory wierzchołków + proceduralna geometria w budżecie ≤ 9k tris) przejścia światłocienia na policzkach, fałdach nosowo-wargowych, powiekach i zmarszczkach pozostają wyraźnie „poligonalne” / stylizowane w kadrze portretowym (z dystansu kamery gry wyglądają znacznie lepiej niż w studiu z 1,2 m).
- **Włosy i dłonie**: włosy są rzeźbionymi bryłami (brak pojedynczych pasm/przezroczystych kart), a dłonie to uproszczone bryły ze złączonymi palcami i osobnym kciukiem — celowy kompromis pod budżet trójkątów i 1 draw calla.
- **Animacja tkanin i szelek**: peleryna gracza oraz szelki fartucha/koalicyjka są przypięte sztywno do kości `B_TORSO` (bez symulacji fizyki tkaniny przy wietrze/biegu), a na zbliżeniu barków pielęgniarki górne zakończenie białej szelki fartucha wciąż rysuje się lekko jako cienki pręt na jasnym tle kitla.
- **Detale kołnierzyka koszuli**: przy bardzo bliskim kadrze u milicjanta i listonosza górna krawędź koszuli i kołnierza marynarki nadal tworzy lekko stylizowane, geometryczne załamanie zamiast miękkich, wywiniętych wyłogów kołnierzyka koszuli wokół węzła krawata.
- **Kierowca (łysina)**: w wariancie `people_faces` losowy seed przydzielił starszemu kierowcy częściową łysinę, której gładka czaszka z bocznymi włosami w zbliżeniu wygląda nieco bardziej „plastikowo” niż wariant z pełnymi włosami.
