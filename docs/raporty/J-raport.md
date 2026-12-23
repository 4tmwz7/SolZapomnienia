# J — system jazdy autem: raport

## Co i gdzie (src/engine)
- **VehiclePhysics.ts** (nowy, czysty TS): model jednośladowy, prędkość wzdłużna i boczna, skręt kół z rozstawem osi i limitem malejącym z prędkością, nasycające się siły opon z kołem tarcia, przenoszenie masy, opory, hamowanie silnikiem, nachylenie, podkrok <= 1/120 s, skrzynia 4/5 biegów z przerwą ciągu i obrotami, ręczny (tył puszcza), samoczynne kontrowanie, ograniczenie bączka i wahadła. S hamuje, wsteczny dopiero po zatrzymaniu (i odwrotnie z W).
  - `CAR_SPECS`: parametry każdego VehicleId (masa, rozstaw, rozkład mas, napęd, przyczepność, moc, bezwładność, miękkość, skręt). `SURFACES`: 8 nawierzchni, mokro przy `weather === 'rain'`.
- **VehicleSurface.ts** (nowy): `surfaceAt(x, z, y)` z danych dróg, wołane co 0,1 s.
- **VehicleFx.ts** (nowy): nadwozie oddzielone od kół (przechył, nurkowanie), pochylenie WSK, światła stop i cofania, ślady opon (600 instancji), kurz/dym/mgła spod kół (220 punktów), stałe pule.
- **Engine.ts** (punktowo, tylko jazda): `stepTaxi`, `driveStep` (ślizg po ścianie, odrzut przy czołowym, próba bez obrotu zanim cofnie ruch), nowe `carDepth` i `rescueStuckCar`, `updateTaxiVisual`, resety, lekkie opóźnienie i oddalenie kamery (wyłączone przy reduceCameraShake), spusty pada (RT gaz, LT hamulec, B ręczny), obroty do `audioEngine.setVehicleEngine` (AudioEngine bez zmian), boczna prędkość w danych dla ambientLife. Kopia sprzed zmian: `jazda/Engine.before-J.ts`.

## Ważne różnice w zachowaniu
- `VehicleDef.grip` i `accel` nie są już używane w jeździe, zastępuje je `CAR_SPECS`. `maxSpeed` jest nadal prawdą na płaskim asfalcie (poza asfaltem i pod górę trochę mniej). WSK nie ma już osobnego mnożnika 1,32.
- Tuning: vmax x1,18, przyczepność x1,18, moc x1,15. Paliwo CPN bez zmian.
- Nic nowego do SaveData, żadnych danych dla mapy.

## Jak sprawdzone
- Liczbowo (`jazda/test.ts`, esbuild + node): wszystkie auta dochodzą do vmax (maluch 0–60 w 2,2 s, hamowanie 1,3 s / 14 m), promień przy 60 km/h 17–26 m, ta sama trasa przy 30/60/144 kl./s różni się o < 0,5 m, brak NaN, na postoju nie obraca się ani nie zsuwa, A w lewo / D w prawo.
- W grze (tryb eksploracji, zdarzenia klawiszy): start, D w prawo i A w lewo, ręczny z obrotem i śladami, wsteczny i wyjazd od bariery, ślizg po barierze pod kątem bez utraty prędkości, ratunek z klina (klin udawany przez podmianę `carBlocked`), serpentyna autopilotem z punktu 30 do 219 z 1073 (ok. 185 m w górę, szuter, 0 nowych zderzeń), Aleja Solna (auta NPC blokują jak dotąd), WSK z pochyleniem, kurz na szutrze.
- `npx tsc --noEmit`: 0 błędów.

## Czego NIE sprawdzono
- Pada (brak urządzenia), dźwięku silnika na ucho, deszczu, piasku, śniegu i skały w grze (tylko liczbowo), skoków, głębokiej wody i granicy świata po zmianie, kursu taxi, kuriera i rajdu (ich kod nie był zmieniany).
- Lamp cofania nie widać na zrzutach (sprawdzone tylko `visible`), świateł stop i przechyłów nie oceniałem z bliska.
- Po ostatnim zmiękczeniu kurzu tylko tsc, bez zrzutu.
- Ratunek z prawdziwej dziury (warunek "5 z 8 stron wyżej") nieprzetestowany.
- Test w przeglądarce bez ekranu miał ok. 25 kl./s i przycięty dt, więc odczucie prowadzenia warto ocenić ręcznie; strojenie to tabela `CAR_SPECS`.

## Do orkiestratora (nie moje pliki)
- W aucie HUD nadal pokazuje na dole "SPACJA · puls latarni solnej", choć Spacja to hamulec ręczny. Warto to podmienić w HudController.
