# Zadanie: realistyczniejsze modele ludzi i pojazdów („Sól Zapomnienia”, Three.js r174 + TS, wszystko proceduralne)

Repo: ~/Projekty/SolZapomnienia (bez gita). Pliki robocze i zrzuty WYŁĄCZNIE w ~/.local/temporary/sol-kolizje/neon/. Zacznij od kopii plików, które zmieniasz, do tego folderu.
Punkt odniesienia (jak jest teraz): ~/.local/temporary/biggame/A.png, B.png oraz ~/.local/temporary/sol-kolizje/hdr/g_off.png. Ludzie wyglądają jak figurki (za duże głowy, płaszcz-kloc, gracz to jajo w kapeluszu), auta jak klocki.

## Cel
Wyraźnie bardziej realistyczne, ale spójne ze stylem gry (PRL 1987, mgła, zabrudzenie). Zero zewnętrznych plików, wszystko w kodzie.

### Ludzie: przechodnie i przewodnicy (AmbientLife `buildPerson`), gracz (SceneBuilder `addFigure` / playerGroup), statyczni NPC (`addFigure`), gracz i NPC we wnętrzach (`buildInteriorAvatar`, `makeNpcMarker` w Engine)
- Proporcje dorosłego: wzrost ok. 7,5 głowy (1,68–1,85 m), wyraźne barki, talia, biodra; nogi ok. 47% wzrostu; łokcie i kolana (dodatkowe stawy), dłonie z kciukiem, buty z podeszwą i obcasem.
- Twarz: oczodoły, nos, usta, żuchwa, uszy, włosy; bez wielkich oczu i uśmiechu. Różne typy (wiek, płeć, zarost).
- Ubrania z grubością i fałdami: poły płaszcza, kołnierz z klapami, rękawy, guziki, kieszenie, pasek, spodnie z kantem, spódnica, chusta. Różne sylwetki.
- Gracz: kapelusz, szalik, poncho/płaszcz i latarnia zostają rozpoznawalne, ale ma normalne ciało.
- Animacja chodu: biodra, kolana, łokcie, stopa płasko na ziemi (bez ślizgania: krok zgodny z prędkością), lekki obrót tułowia. Zachowaj istniejące pola rigów (`legL`, `armL`, `body`…) albo popraw wszystkie miejsca użycia.
### Pojazdy: Autosan H9, Fiat 125p, Maluch, Polonez, Żuk, Nysa MO, Star 266, Jelcz, Ursus, łódź rybacka (AmbientLife) oraz auta gracza (Engine `getOrCreateVehicleModel`: Maluch, 125p, Polonez, Wołga GAZ-24, WSK-125)
- Prawdziwe wymiary (m): Maluch 3,05×1,38×1,34; 125p 4,23×1,61×1,44; Polonez 4,27×1,65×1,38; Wołga 4,74×1,80×1,49; Żuk 4,48×1,76×2,10; Nysa 4,51×1,79×1,99; Autosan H9-21 10,0×2,50×2,90; Star 266 6,80×2,50×2,64; WSK ok. 1,98 m dł.
- Obłe nadwozia z ciągłym przekrojem (loft z wielu przekrojów, normalne wygładzone, ostre tylko przetłoczenia), nadkola, szczeliny drzwi i maski, listwy, zderzaki, atrapa, reflektory z odbłyśnikiem i szkłem, lampy tylne, klamki, lusterka, wycieraczki, rejestracje, uszczelki.
- Półprzezroczyste szyby, za nimi wnętrze: fotele, kierownica, deska, kierowca (prosta sylwetka) w autach w ruchu.
- Koła: opona z profilem, felga z otworami, dekiel; skręcane przednie, jeśli to proste.
- Lakier: clearcoat lub mocniejsze odbicie, brud przy progach i nadkolach w kolorach wierzchołków, rdza.

## Ograniczenia
- Wydajność (Intel Arc iGPU, 2880×1800): scalanie po materiałach z kolorem wierzchołków jak teraz (`ModelBuilder`), postać ≤ 8 draw calli i ≤ 9 tys. trójkątów, auto ≤ 8 draw calli + koła i ≤ 25 tys.; współdzielone geometrie; prosty LOD powyżej ok. 60 m. Bez PointLight.
- Nowe modele wydziel do `src/engine/models/People.ts` i `src/engine/models/Vehicles.ts`; w AmbientLife/Engine/SceneBuilder podmień tylko budowę modelu.
- NIE zmieniaj logiki ruchu, tras, kolizji ani plików Collision.ts, HdrOutput.ts, PostPipeline.ts, ShaderPatches.ts, ScreenSpaceRTPass.ts, FsrUpscalePass.ts, Shaders.ts, src/ui, src/data (świeżo przerobione pod wydajność; użytkownik narzeka na małe FPS, więc nowe modele nie mogą jej popsuć: LOD i scalanie są obowiązkowe). Inny agent właśnie dodał kolizje liczone z wymiarów modeli: przód pojazdu = +Z, środek w (0,0), koła na y=0 mają zostać. Edytuj punktowo i tuż przed zmianą czytaj aktualną wersję pliku.
- Zachowaj `userData` (np. spin, dynamic, wheels), nazwy i kanały materiałów świateł (`headlightMat`…).

## Weryfikacja
Render w ~/.cache/ms-playwright/chromium_headless_shell-1248 (bez okna; wzór: ~/.local/temporary/biggame/world.ts, view.ts, shot.sh; ścieżki tam wskazują stary folder BigGame). Zrób zbliżenia każdego pojazdu (3/4 przód i tył) i co najmniej 8 postaci (przód, bok, krok w ruchu) oraz scenę uliczną z wysokości kamery gry. Obejrzyj zrzuty i popraw to, co wygląda na klocek, dziurę lub przenikanie; co najmniej dwie rundy poprawek. Potem `npm run build` = 0 błędów. Każde polecenie z `timeout`.
Raport (krótko): co zmienione, draw calle i trójkąty przed/po, ścieżki zrzutów, czego nie zrobiono. Zapisz go też w ~/.local/temporary/sol-kolizje/N-raport.md.
