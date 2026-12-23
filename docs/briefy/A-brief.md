# Zadanie A: pełne kolizje świata („Sól Zapomnienia”, Three.js + TS)

Repo: ~/Projekty/SolZapomnienia (nie ma gita; kopia sprzed zmian: ~/.local/temporary/sol-kolizje/src-przed).
Pliki robocze, skrypty testowe, zrzuty: WYŁĄCZNIE ~/.local/temporary/sol-kolizje/ (nie /tmp, nie w repo).
Równolegle inny agent zmienia: src/ui/*, src/main.ts, src/data/objectives.ts, src/systems/GameStore.ts, src/types/game.ts, src/styles/main.css. NIE dotykaj ich. Twoje: src/engine/* (SceneBuilder, InteriorBuilder, AmbientLife, Engine, nowy Collision.ts). Jeśli tsc zgłasza błąd w jego plikach, zignoruj i sprawdź ponownie później.
Edytuj punktowo (Edit), nie przepisuj plików. Komentarze po polsku, w stylu kodu, oszczędnie.

## Problem (potwierdzony przez użytkownika na zrzucie: gracz stoi W studni)
- Na zewnątrz kolidery AABB mają tylko duże budynki (`addCollider`/`addColliderCarved` w SceneBuilder), do tego wycinane kwadratami 4,4–4,6 m wokół punktów interakcji, więc przez ściany przy drzwiach się przechodzi. Brak: studnia, słupy, latarnie, płoty, drzewa, głazy, beczki, skrzynie, łodzie, wagony, nagrobki, kapliczki, figury NPC itd.
- Ludzie (`walkers`, `guides`, statyczni NPC) i pojazdy (`vehicles`, `parked`, taksówka gracza, drezyna, łódź) nie kolidują z niczym. Pojazdy jadą w obie strony tą samą osią drogi i przenikają się.
- Wnętrza mają ręczne kolidery; nie wiadomo, czy komplet.

## Rozwiązanie

### 1. `src/engine/Collision.ts`
- Kształty: AABB, OBB (cx,cz,ux,uz,hx,hz), koło. Każdy z maską pasma: `GROUND`, `WATER3`, `WATER2`, `WATER1` (łódź przy danym poziomie wody), `DECK` (estakada kolejowa) oraz flagą `soft` (nie zatrzymuje aut: słupki U-1a, znaki, cienkie sztachety).
- `CollisionWorld`: siatka przestrzenna (komórka ~4 m; duże kształty też), `resolveCircle(x,z,r,mask,opts)` (wypychanie jak obecne, kilka iteracji, ślizg po ścianie), `overlaps`, `raycast`/`segmentHit` do pocisków. Zero alokacji na klatkę. Zastąp nim `ColliderGrid` w Engine (także we wnętrzach).
- Generator kształtów z geometrii: wejście = geometria + macierz świata + skala; wycina trójkąty do pasma wysokości [grunt+0,45; grunt+1,8] (grunt = `getTerrainHeight` w miejscu bryły; dla długich brył licz lokalnie, bo teren jest pochyły) i osobno do pasm wody [w−0,4; w+1,2] dla wysokości 4,8 / 2,3 / 0,2 (sprawdź WATER_HEIGHTS), jeśli bryła tam sięga i jest tam woda, oraz do pasma pokładu estakady przy torze drezyny. Puste → brak kształtu. Pudełko → OBB; walec/stożek/kula pionowe → koło; inne bryły o rozmiarze ≤ 1,6 m → OBB minimalne; większe (kadłuby, łuki, scalone) → raster ok. 0,35 m scalony w prostokąty AABB (łuk ma zostać przechodni!). Pomijaj kształty w całości zawarte w innym oraz mikroelementy (< 6 cm w obu osiach).
### 2. SceneBuilder: automatyczne zasilanie
- Podepnij generator w `StaticBaker.add` (wszystkie statyczne bryły spod roota przez nie przechodzą, także `bakeList`: słupki płotów, poręcze, słupy). Pomijaj: materiały świecące/poświaty/woda/wire, `plain` podkłady i szyny, deski kładek, rośliny.
- Grupy `userData.dynamic` (21 miejsc) są pieczone we własnym układzie: przejrzyj i dodaj kształty tam, gdzie to bryła stojąca w miejscu (figury NPC → koło 0,45; koła śluz, kolebki, dzwony na ziemi). Łodzie `floats` → kształt w paśmie wody i/lub gruntu.
- Drzewa (`treeSites`, po przycięciu `standing`): koło pnia wg gatunku i skali (0,18–0,45 m). Instancjonowane głazy/rekwizyty (`kits`, `flora`): koło, jeśli wystają > 0,5 m i są twarde; trzcina, trawa, krzaki – nic.
- Szkielety domów: nowe ściany mają być SZCZELNE także przy drzwiach. Stare `addColliderCarved` zostaw tylko tam, gdzie coś jeszcze daje, ale wycinanie wokół punktów chronionych nie może dotyczyć kształtów z generatora. Gracz ma nadal móc dojść na < 4,3 m (INTERACT_RADIUS_OUTSIDE = 4,8) do każdego punktu interakcji.
- `hitsCollider` używany przy rozmieszczaniu roślin ma działać jak dotąd (nie zmieniaj wyglądu świata), więc trzymaj nowe kształty osobno.
- Studnia w Starym Przypławiu (−5,6; −315,5) stoi NA pasie jezdni (biała linia przechodzi przez nią). Przesuń ją obok drogi w puste miejsce niedaleko. Podobnie inne statyczne rekwizyty, które wejdą w trasy pojazdów/przechodniów: przesuń rekwizyt albo popraw trasę.
### 3. AmbientLife: ruch z kolizjami
- Wymiary OBB dla każdego rodzaju pojazdu (z bounding boxa modelu), pojazdy zaparkowane → statyczne OBB.
- Pas ruchu: przesunięcie jadących aut w prawo od osi (ok. 1,5–1,8 m, sprawdź szerokość namalowanej jezdni), płynnie na nawrotach, żeby mijały się bez przenikania.
- Hamowanie: patrz w przód wzdłuż trasy na dystans zależny od prędkości; przeszkody = gracz pieszo, pojazd gracza, przechodnie, inne auta, wrogowie nie. Płynne zwalnianie/ruszanie (`curSpeed`), koła kręcą się wg faktycznej prędkości. Gdy gracz blokuje > 2 s – klakson (callback do Engine → istniejący dźwięk klaksonu, cicho, z odstępem). Zakleszczenie auto–auto: pierwszeństwo wg indeksu, a po 4 s jedno z aut może przejechać przez drugie (tylko auto–auto).
- Przechodnie: koło 0,38; omijają gracza i siebie płynnym odsunięciem w bok (do ~1,3 m), a gdy się nie da – stają. Przed nadjeżdżającym autem gracza (czas do zderzenia < 1,2 s) odskakują na bok; nigdy nie da się nikogo przejechać: pojazd gracza jest wtedy wyhamowany. Bez brutalności.
- API dla Engine: wpis stanu aktorów (gracz/pojazd) + `resolveDynamic(x,z,r,...)`, zero alokacji.
### 4. Engine
- Pieszy: najpierw dynamiczne, na końcu statyczne wypchnięcie (statyczne zawsze wygrywa), podział kroku gdy przesunięcie > 0,35 m (unik 26 m/s!). Kolizja też z zaparkowaną taksówką, łodzią, drezyną, wrogami (miękko). Maska GROUND albo DECK, gdy gracz stoi na estakadzie.
- Auto gracza: dwa (dłuższe pojazdy: trzy) koła wg długości, podkroki, statyczne + dynamiczne; uderzenie wyhamowuje wg składowej prostopadłej (ślizg po ścianie nie zatrzymuje), przy > 7 m/s lekki wstrząs `cameraShake` i dźwięk uderzenia (dodaj krótki proceduralny w AudioEngine: `playCollision(strength)` – to jedyna zmiana w src/systems), uderzone auto staje na 2 s.
- Łódź: kolizje w paśmie WATERn (domy, słupy, mosty, łodzie rybackie, korony drzew pomiń), ślizg zamiast zatrzymania.
- Wrogowie: rozpychanie między sobą i z graczem (nie nakładają się na gracza), statyczne bez zmian. Pociski zatrzymują się na ścianach.
- Drezyna staje przed przeszkodą dynamiczną na torze.
- Bezpiecznik: `placePlayerExterior`, wyjście z wnętrza, wysiadanie, wczytany zapis → jeśli miejsce jest zajęte, spiralne szukanie najbliższego wolnego i suchego punktu.
### 5. Wnętrza
- Tym samym generatorem (pasmo 0,3–1,6 m) dołóż brakujące kształty z gotowej grupy wnętrza (z pominięciem markerów, poświat, rzeczy ruchomych jak wagony metra – te obsłuż osobno, jeśli gracz może w nie wejść). Nie zablokuj przejść: promień gracza 0,3.

## Kryteria akceptacji (napisz skrypt i podaj liczby)
Bundluj przez node_modules/.bin/esbuild i uruchamiaj w ~/.cache/ms-playwright/chromium_headless_shell-1248 (bez okna; wzór: ~/.local/temporary/biggame/world.ts i wshot.sh, tam ścieżki wskazują stary folder BigGame). Nie otwieraj żadnych okien.
1. Osiągalność: flood-fill (siatka ≤ 0,4 m, promień 0,5) od PLAYER_SPAWN i od przystanków/lądów, przed i po zmianie: każdy punkt interakcji (artefakty, echa, POI, NPC, śluzy, drzwi `exteriorX/Z` i `returnX/Z`, przystanki, minigry, przewodnicy, taxi/drezyna/łódź, CPN, garaż, kryjówka, bramki rajdu, cele kursów) osiągalny wcześniej ma być osiągalny teraz (< 4,3 m od wolnego osiągalnego punktu, na odpowiednim poziomie wody).
2. To samo we WSZYSTKICH wnętrzach (promień interakcji 2,8): artefakty, echa, NPC, minigry, rekwizyty, wyjście, od punktu startowego.
3. Trasy pojazdów (z OBB i przesunięciem pasa) oraz przechodniów nie przecinają twardych kształtów statycznych.
4. Symulacja 10 min gry AmbientLife (dt 1/60, gracz w kilku punktach, też stojący na jezdni): zero nakładania gracz–auto i gracz–człowiek, żadnego trwałego zakleszczenia; podaj ile razy zadziałało przenikanie auto–auto.
5. Studnia: gracz idący w nią z 16 kierunków nigdy nie wchodzi do środka. To samo dla próbki 200 losowych kształtów.
6. Koszt: czas budowy kształtów (cel < 400 ms), liczba kształtów, średni czas `resolveCircle` (< 20 µs).
7. `npm run build` bez błędów.
Każde polecenie z `timeout`.

Raport końcowy (krótko): co zmienione (plik:linia), wyniki 1–7 liczbami, czego nie udało się zweryfikować, co przesunąłeś w świecie. Nie pisz „gotowe”, jeśli któryś punkt nie przechodzi.
