# Sól Zapomnienia: Kronika Zalanych

> **Uwaga, slop:** to gra w pełni wygenerowana przez AI. Kod, fabuła, dialogi, grafika i dźwięk, wszystko napisał model na podstawie poleceń człowieka.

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

Gotowe paczki są w [Releases](../../releases).

## Paczki: Windows, Linux, Android

Najpierw `npm install` i `npm run build` w katalogu głównym. Pliki lądują w `release/` i `android/app/build/outputs/apk/release/`.

| Paczka | Polecenie | Wymaga |
|---|---|---|
| Linux `.AppImage` | `cd desktop && npm install && npm run linux` | Node 20+ |
| Windows `.exe` (bez instalacji) | `cd desktop && npm install && npm run win` | Node 20+, na Linuksie też Wine |
| Android `.apk` | `cd android && gradle assembleRelease` | JDK 17+, Gradle 8.13+, Android SDK 35 |

### Aktualizacje

Od wersji po 1.4.0 gra sama szuka nowego wydania przy starcie, pobiera je w tle i pokazuje to na ekranie tytułowym.

- **Windows i Linux:** plik gry podmienia się na nowy, a nowa wersja rusza przy następnym uruchomieniu albo od razu po kliknięciu. Nazwa pliku zostaje stara, żeby skróty dalej działały.
- **Android:** po pobraniu trzeba kliknąć „Zainstaluj” i potwierdzić w oknie systemu.

Każdy plik musi zgadzać się z sumą SHA-256 podaną przez GitHuba. Zapisy gry zostają. Automatyczne pobieranie można wyłączyć na ekranie tytułowym.

Klucz podpisu APK trzyma się poza repozytorium, w `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`). Bez niego APK dostaje podpis testowy. Aktualizacja wgra się na starą wersję tylko z tym samym kluczem.

### Wydania na GitHubie

Tag `v1.2.3` uruchamia [workflow](.github/workflows/paczki.yml), który buduje wszystkie trzy paczki, sprawdza, czy wersje na Windows i Linuksa się uruchamiają, i tworzy z nich wydanie. Numer wersji bierze się z taga:

```bash
git tag v1.1.0
git push origin v1.1.0
```

Wcześniej trzeba raz dodać dwa sekrety w Settings → Secrets and variables → Actions. Bez nich wydanie się zatrzyma, bo APK z innym podpisem nie zaktualizuje zainstalowanej gry.

| Sekret | Wartość |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | wynik `base64 -w0 android/solzapomnienia.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | `storePassword` z `android/keystore.properties` |

Zmiana w `desktop/`, `android/` albo w samym workflow uruchamia próbne budowanie bez wydania. Sprawdza ono też, czy paczki na Windows i Linuksa umieją się zaktualizować.

Na telefonie można grać poziomo i pionowo.

Android: wersja 8.0 lub nowsza, Android System WebView 105 lub nowszy.

## Co jest w grze

- **Historia I: Kronika Zalanych.** Łączysz tropy w zeznania, otwierasz śluzy, a opadająca woda odsłania kolejne części doliny.
- **Historia II: Sprawa Szybu Siódmego.** Osada Szyb-7, Góra Solna i kopalnia S-47: 61 km chodników, 13 wielkich grot, do 350 m w głąb, górnicy przy pracy i wagoniki.
- **Historia III: Solnogród, Wybory w Cieniu.** Polityczna intryga w stolicy województwa.
- **Finał: Noc Obecności.** Po ukończeniu trzech historii dzwonią wszystkie telefony w województwie. Trzy taśmy, głosy ze wsi, wejście na antenę z masztu RTCN i cztery wyjścia zależne od tego, jak skończyły się historie.
- **Tryb Eksploracji.** Wszystko odblokowane, bez zapisu.
- **Test płynności w menu.** Przelot po najcięższych miejscach, FPS na końcu, dobranie grafiki i wynik gotowy do skopiowania.
- **Zapis do pliku .json.** Postęp można pobrać i wczytać z menu na innym urządzeniu.

Świat ma 30 × 30 km:

![Mapa województwa](docs/zrzuty/mapa.jpg)

- dolina, Solnogród z organicznym układem ulic, obwodnica, pola „Złoty Kłos”,
- wyżyny, pagórki i doliny rzek w całym województwie; Solnogród stoi na wzgórzach,
- masyw ze szczytem Śpiący Górnik (2000 m), jeziorami i koleją linową,
- morze z miasteczkiem „Słone Piaski” (1,6 km deptaku, hotele, rynek, wesołe miasteczko z diabelskim młynem, port rybacki), lotnisko z własną awionetką,
- metro, taksówka, kurier, zlecenia foto, firma rolnicza, wraki klasyków do odbudowy.
- osiem wsi, każda z własnym układem, dwojgiem mieszkańców, ich sprawą i zabawą (targ, potańcówka, wędkowanie, kości, karne, bombki, panwie z solą, strzelnica),
- sklepy GS na wzgórzach z tablicą zleceń i zabawami z tamtych lat: wyścig kapsli, flipper, guma z historyjką, skup butelek, saturator, kwas z beczki, autobus „ogórek” i kino objazdowe.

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

**Telefon.** Lewy kciuk rusza gałką (do oporu: bieg), prawy obraca kamerę, dwa palce przybliżają. Przyciski po prawej zmieniają się zależnie od tego, czym jedziesz. Kodeks, mapa, sklep i reszta są pod przyciskiem w rogu; „wstecz” zamyka okno albo otwiera menu. Wersję telefoniczną można obejrzeć na komputerze, dopisując `?mobile=1` do adresu.

## Budowa kodu

TypeScript, Three.js r174 i Vite. Ok. 139 tys. linii w `src/`.

| Folder | Zawartość |
|---|---|
| `src/main.ts` | start gry i połączenie modułów |
| `src/data/` | treść i dane: fabuła, świat, ulice, zlecenia |
| `src/engine/` | świat 3D, fizyka, kolizje, ruch uliczny, grafika |
| `src/engine/models/` | modele ludzi i pojazdów |
| `src/systems/` | zapis (`GameStore`), dźwięk, radio, pad |
| `src/mobile/` | interfejs i sterowanie na telefonie |
| `src/ui/` | HUD, mapa, dialogi, minigry, przerywniki |
| `dist/` | skompilowana gra |
| `desktop/` | okno na Windows i Linuksa (Electron) |
| `android/` | aplikacja na Androida (WebView) |
| `tools/` | skrypty pomocnicze |
| `docs/` | [zasady i stan projektu](docs/PROJEKT.md), raporty, briefy, zrzuty |
