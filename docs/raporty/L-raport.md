# Raport L: lotnisko Solnogród-Północ i samoloty

## Uwaga dla orkiestratora (ważne)
Podczas równoległej pracy z `src/engine/CapitalWorldBuilder.ts` zniknęło wywołanie
`airport.update(t, playerX, playerZ);` (w `update`, przed `for (const l of lakes)`).
Skutek: wszystkie liniowce leżą w (0,0,0) i nic się nie animuje. Przywróciłem je.
Przed oddaniem całości sprawdź: `grep -c "airport.update" src/engine/CapitalWorldBuilder.ts` → 1.

## Co i gdzie
Nowe pliki:
- `src/data/airport.ts`: stałe, spłaszczenie terenu z profilem drogi, strefa bez lasu, dane dla mapy, stan samolotu.
- `src/engine/airportModels.ts`: modele Tu-134, Ił-18, An-24 („Aero-Sól”) i Wilgi.
- `src/engine/AirportBuilder.ts`: pas 2,2 km, kołowanie, płyta, terminal z neonem, wieża, 2 hangary, aeroklub z kasą, cysterna, schodki, wózki, ogrodzenie, rękaw, parking, ludzie, kolizje, ruch liniowców (cykl 270 s, przesunięcie 90 s), dźwięk zależny od odległości.
- `src/engine/PlaneSystem.ts`: zakup (85 000 zł), wsiadanie, fizyka lotu, kamera z kokpitem, HUD, podpowiedzi, twarde lądowanie, zawracanie na granicy świata.
- `src/engine/FarView.ts`: tani daleki plan widziany z powietrza.
- `src/styles/plane.css`.

Drobne zmiany we wspólnych: CapitalWorldBuilder.ts, Engine.ts, GameStore.ts (`ownsPlane`, `buyPlane`, zapis pozycji pod hangarem w locie), AudioEngine.ts (`sfxBus`), types/game.ts, data/world.ts (`ft_lotnisko`).
Kopie sprzed zmian: `lot/bak/`.

## Dane dla mapy (export z `src/data/airport.ts`)
- `AIRPORT_MAP`: pas x 3300..5500, z -9600, szer. 45; płyta x 3840..4560, z -9515..-9420;
  droga [[4440,-9325],[4500,-9325],[4500,-7313]]; etykieta (4350,-9480).
- `PLANE_STATE` {x, z, yaw, owned, flying}: pozycja Wilgi gracza.
- Szybka podróż: `ft_lotnisko` (4440,-9325).

## Sprawdzone w grze
- Zakup w kasie, zapis, przeładowanie: samolot i gotówka zostają.
- Autopilotem wysyłającym tylko klawisze: wsiadanie, kołowanie, start, krąg nad miastem, lądowanie, wyjście na ziemię.
  Ten przelot był przed późniejszymi zmianami mgły i kokpitu; po wszystkim sprawdziłem już tylko wsiadanie i rozbieg.
- Rozbicie (powrót pod hangar), szybka podróż w locie, sprowadzenie Wilgi, B w locie nie otwiera tablicy.
- Zrzuty: fazy lotu Tu-134, postój Ił-18 i An-24, lotnisko, droga, miasto z powietrza.
  Poprawione: ząbkowany pasek malowania i zbłąkana żółta kostka obok schodków.
- `npx tsc --noEmit`: 0 błędów.

## Niesprawdzone
Gamepad, tryb eksploracji w grze (tylko kod), dźwięk na słuch, lądowanie w polu,
zawracanie na granicy świata, sterowanie myszą, mapa (M) w locie, uderzenie w budynek, lot nad górą.
FPS nie mierzone.
