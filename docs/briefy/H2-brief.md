# Test w grze (Haiku) — tylko sprawdzanie, NIE zmieniaj kodu w projekcie
Gra „Sól Zapomnienia” jest już otwarta na niewidocznym pulpicie `claude-test-fps1` (Brave, port debugowania 9351, adres http://127.0.0.1:8951/). NIE otwieraj drugiej kopii (mało RAM), nie zamykaj tej, nie buduj, nie ruszaj ekranu użytkownika. Nie mierz FPS. Pliki tylko w `~/.local/temporary/sol-kolizje/haiku2/`.
Narzędzia (katalog `~/.local/temporary/sol-kolizje/fps`):
- `timeout 55 node wej.mjs` — odświeża grę i wchodzi do trybu Eksploracji (ok. 15 s).
- `./go.sh ../haiku2/nazwa.jpg 'js' sleep:2000 key:KeyE,100 'js'` — wykonuje kroki i robi zrzut; potem OBEJRZYJ zrzut narzędziem Read.
- `node cdp.mjs 9351 'js' ...` — bez zrzutu. Haki: `__e` (Engine), `__gs` (GameStore), `__hud`, `__mine`, `__cap`. `__e.placePlayerExterior(x,z,true)` przenosi gracza; `__e.keys.add('KeyW')`/`.delete` trzyma klawisz; `__e.setTimeOfDayHour(12)`.
Klawisze i czynności: kod w `~/Projekty/SolZapomnienia/src` (HelpCard.ts, PlaneSystem.ts), raporty `L-raport.md`, `W-raport.md`, `Z-raport.md` w `~/.local/temporary/sol-kolizje/`.
Najpierw podepnij zbieranie błędów: `window.__err=[];addEventListener('error',e=>__err.push(e.message));const c=console.error;console.error=(...a)=>{__err.push(a.join(' ').slice(0,200));c(...a)}` i na koniec każdego punktu odczytaj `__err`.
Sprawdź po kolei (na każdy punkt najwyżej ok. 5 minut; jak nie wychodzi, zapisz dlaczego i idź dalej):
1. Samolot na lotnisku: wsiądź, rozpędź, wystartuj, leć ok. 20 s (zrzut z powietrza), kamera, wyjście z lotu.
2. Wnętrza stolicy: wejdź do 3 różnych budynków, przejdź się, wyjdź; czy gracz wraca na zewnątrz w sensowne miejsce.
3. Metro/kolej: wejdź na stację, przejedź na inną, wyjdź.
4. Zarobki: uruchom jedną pracę w stolicy i sprawdź, czy da się ją zacząć i czy pieniądze lub postęp się zmieniają (w Eksploracji kasa jest nielimitowana, więc patrz na postęp/komunikat).
5. Śmierć i odrodzenie gracza: odbierz całe zdrowie, zobacz, gdzie i czy się odradza.
6. Masyw: przejdź 60 s szlakiem przy schronisku (okolice x 11850, z −11060) i przejedź autem odcinek drogi `zarzecka` przez (12599, −9690); czy auto nie wpada w uskok.
Raport `~/.local/temporary/sol-kolizje/H2-raport.md`: tabela punkt / działa, nie działa, niesprawdzone / dowód (zrzut) / opis błędu z krokami. Pisz tylko to, co naprawdę widać. Odpowiedź końcowa: ta tabela w skrócie.
