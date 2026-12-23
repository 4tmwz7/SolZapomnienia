# Sól Zapomnienia: Kronika Zalanych

Przygodowa gra 3D z otwartym światem w przeglądarce. Polska, rok 1987: zalana dolina, górnicze miasteczko i stolica województwa, a we wszystkim sól. Cała grafika powstaje proceduralnie w kodzie, bez gotowych modeli.

![Masyw górski](docs/zrzuty/masyw.jpg)

| Stary Przypław | Solnogród |
|---|---|
| ![Stary Przypław](docs/zrzuty/stary-przyplaw.jpg) | ![Solnogród](docs/zrzuty/solnogrod.jpg) |
| **Lotnisko** | **Kurort nocą** |
| ![Lotnisko](docs/zrzuty/lotnisko.jpg) | ![Kurort](docs/zrzuty/kurort-noc.jpg) |

## Uruchomienie

```bash
npm install
./play.sh
```

`play.sh` uruchamia gotową wersję z `dist/` i otwiera przeglądarkę (najpierw Brave/Chromium, bo tylko one pokazują grę w HDR). Inna przeglądarka: `BROWSER_CMD=firefox ./play.sh`.

| Polecenie | Co robi |
|---|---|
| `npm run dev` | serwer deweloperski z podglądem zmian |
| `npm run build` | sprawdzenie typów i kompilacja do `dist/` |
| `npm run preview` | podgląd skompilowanej wersji |

Paczka zip z gotową grą jest w [Releases](../../releases).

## Co jest w grze

- **Historia I: Kronika Zalanych.** Łączysz tropy w zeznania, otwierasz śluzy, a opadająca woda odsłania kolejne części doliny.
- **Historia II: Sprawa Szybu Siódmego.** Osada Szyb-7, Góra Solna i kopalnia S-47 z jeżdżącymi wagonikami.
- **Historia III: Solnogród, Wybory w Cieniu.** Polityczna intryga w stolicy województwa.
- **Tryb Eksploracji.** Wszystko odblokowane, bez zapisu.

Świat ma 30 × 30 km:

![Mapa województwa](docs/zrzuty/mapa.jpg)

- dolina, Solnogród z organicznym układem ulic, obwodnica, pola „Złoty Kłos”,
- wyżyny, pagórki i doliny rzek w całym województwie; Solnogród stoi na wzgórzach,
- masyw ze szczytem Śpiący Górnik (2000 m), jeziorami i koleją linową,
- morze z miasteczkiem „Słone Piaski” (1,6 km deptaku, hotele, rynek, wesołe miasteczko z diabelskim młynem, port rybacki), lotnisko z własną awionetką,
- metro, taksówka, kurier, zlecenia foto, firma rolnicza, wraki klasyków do odbudowy.

## Sterowanie

| Klawisz | Działanie |
|---|---|
| WASD, Shift | ruch, bieg |
| mysz (przeciąganie) lub strzałki | kamera |
| E | interakcja, wsiadanie i wysiadanie |
| Spacja | puls latarni; w aucie hamulec ręczny |
| klik lub G / C / H | atak / unik / leczenie |
| 1–4 | broń |
| J / M / F / K | kodeks / mapa / radio / postać |
| V / T / P | pogoda / pora dnia / tryb pocztówki |
| I | panel Eksploracji |
| F1 / F3 / F8 | pomoc / licznik wydajności / oscyloskop |

Gra obsługuje też pada.

## Budowa kodu

TypeScript, Three.js r174 i Vite. Ok. 139 tys. linii w `src/`.

| Folder | Zawartość |
|---|---|
| `src/main.ts` | start gry i połączenie modułów |
| `src/data/` | treść i dane: fabuła, świat, ulice, zlecenia |
| `src/engine/` | świat 3D, fizyka, kolizje, ruch uliczny, grafika |
| `src/engine/models/` | modele ludzi i pojazdów |
| `src/systems/` | zapis (`GameStore`), dźwięk, radio, pad |
| `src/ui/` | HUD, mapa, dialogi, minigry, przerywniki |
| `dist/` | skompilowana gra |
| `tools/` | skrypty pomocnicze |
| `docs/` | [zasady i stan projektu](docs/PROJEKT.md), raporty, briefy, zrzuty |
