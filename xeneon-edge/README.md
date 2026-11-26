# Widgety iCUE dla Corsair Xeneon Edge

## Najprościej: EdgeHelper.exe

1. Pobierz **EdgeHelper.exe** z wydania **„Edge Helper (Xeneon Edge)”** w zakładce *Releases* tego repozytorium
   (budowany automatycznie przez GitHub Actions).
2. Uruchom go. Windows może pokazać ostrzeżenie SmartScreen (program nie jest podpisany): *Więcej informacji → Uruchom mimo to*.
3. Otworzy się strona **http://127.0.0.1:5577**. Pobierz z niej widgety, kliknij je dwukrotnie (albo iCUE → Widgety → +)
   i przeciągnij na Edge. Na tej samej stronie połączysz Discorda (opcjonalnie).

Pomocnik działa w tle, sam uruchamia się z Windows (wyłączysz to na stronie) i nie wymaga Pythona.
Dane (np. logowanie Discord) trzyma w `%APPDATA%\EdgeHelper`.

---

Natywne widgety do iCUE (pliki `.icuewidget`) są w folderze **`icue/`**, a gotowe paczki w **`icue/dist/`**:

| Widget | Plik | Co robi |
|---|---|---|
| **Edge Music** | `icue/dist/edge-music.icuewidget` | „Teraz gra”: okładka, tytuł, wykonawca, album, odtwórz/pauza/poprzedni/następny, kolory dopasowane do okładki. Korzysta z wbudowanej wtyczki iCUE *Media Data Provider* (bez instalowania czegokolwiek). Działa ze Spotify, Apple Music, iTunes, TIDAL, Deezer, YouTube Music/SoundCloud w przeglądarce itd. |
| **Edge Dashboard** | `icue/dist/edge-dashboard.icuewidget` | Zegar, kalendarz, pogoda (Open-Meteo), minutnik Pomodoro, lista zadań. |
| **Edge Discord** | `icue/dist/edge-discord.icuewidget` | Serwer Discord: kto jest online, w co gra, kto siedzi na kanałach głosowych, przycisk „Dołącz”. |

## Instalacja

1. Wymagane **iCUE 5.47 lub nowsze** (Windows).
2. W iCUE otwórz **Widgety → +** i wskaż plik `.icuewidget` (albo kliknij plik dwukrotnie).
3. Przeciągnij widget na ekran Xeneon Edge i wybierz rozmiar: S, M, L lub XL (poziomo albo pionowo).
   Układ dopasowuje się sam; w mniejszych rozmiarach część paneli jest ukrywana.

## Ustawienia (w iCUE, po kliknięciu widgetu)

- **Edge Dashboard → Weather → City**: nazwa miasta (np. `Kraków`) albo współrzędne `50.06,19.94`.
- **Edge Discord → Discord Server ID**: ID serwera. Najpierw w Discordzie włącz
  *Ustawienia serwera → Widget → Włącz widget serwera* (stamtąd skopiujesz też ID).
- Wszystkie: **Widget Personalization**, czyli kolor tekstu, kolor akcentu, kolor tła i przezroczystość tła.

## Aktualizacja

Po zaimportowaniu nowej wersji usuń widget z ekranu Edge i dodaj go ponownie, bo iCUE trzyma stary rozmiar i położenie.

## Budowanie ze źródeł

```
python icue/build.py        # tworzy icue/dist/*.icuewidget (zwykły ZIP zawartości folderu)
```
Opcjonalnie oficjalny walidator: `npm install -g icuewidget-cli`, potem `icuewidget validate icue/edge-music`.

## Edge Music: pozycja i długość utworu

Wbudowana wtyczka multimediów iCUE nie podaje pozycji ani długości utworu (ani losowania/powtarzania).
Dlatego Edge Music umie korzystać z małego **pomocnika** (`music/music_server.py`), który czyta te dane
prosto z Windows. Gdy pomocnik działa, widget sam to wykrywa i pokazuje:

- pozycję i długość utworu oraz pasek, który można **przeciągnąć palcem, żeby przewinąć**,
- przyciski **losowo** i **powtarzanie** (wszystkie / jeden utwór),
- nazwę aplikacji, z której gra muzyka (Spotify, Apple Music, TIDAL…).
- **suwak głośności aplikacji, która gra** (np. tylko Spotify, bez ruszania głośności systemu) z przyciskiem wyciszenia.
  Jeśli nie da się znaleźć sesji audio aplikacji, suwak steruje głośnością systemu (podpis „System”).

Bez pomocnika widget działa dalej na samej wtyczce iCUE (okładka, tytuł, sterowanie, animowany korektor zamiast paska).

**Instalacja pomocnika:** najprościej `EdgeHelper.exe` (patrz początek). Ręcznie, z Pythonem:
1. Zainstaluj Pythona z python.org i zaznacz *Add python.exe to PATH*.
2. Kliknij dwukrotnie `music/install-autostart.bat`. Zainstaluje zależności, uruchomi pomocnika
   i doda go do autostartu Windows (działa w tle, bez okna).
3. Sprawdzenie: `http://127.0.0.1:5577/api/state` w przeglądarce powinno pokazać aktualny utwór.

Wyłączenie: `music/uninstall-autostart.bat`. Pomocnik nasłuchuje tylko lokalnie (127.0.0.1), nie jest dostępny z sieci.

## Edge Discord: logowanie na własne konto

Widget Edge Discord może pokazywać **Twoje konto** w układzie jak klient Discord:
- u góry **ikony serwerów**: dotknięcie przełącza serwer,
- po lewej **kanały głosowe z osobami** (dotknięcie kanału = dołączenie) i **kanały tekstowe**,
- na środku **rozmowa**: duże awatary, zielona obwódka u osoby mówiącej, znaczek wyciszenia, **głośność każdej osoby −/+**, czas rozmowy,
- po prawej **czat** wybranego kanału tekstowego, na żywo (tylko odczyt; odpisujesz w aplikacji Discord),
- na dole: Ty, **baner powiadomień** (np. kto dzwoni) i przyciski **Mikrofon, Dźwięk, Ekran, Kamera, Soundboard, Rozłącz**. Używa oficjalnego Discord RPC przez aplikację
Discord na PC (jak Stream Deck); bez tokenów konta i bez „self-botów”, więc zgodnie z regulaminem Discorda.

1. Zainstaluj pomocnika (patrz wyżej, `music/install-autostart.bat`). Ten sam pomocnik obsługuje muzykę i Discord.
2. Na komputerze otwórz **http://127.0.0.1:5577/discord** i wykonaj 3 kroki ze strony:
   - utwórz własną aplikację na discord.com/developers/applications,
   - skopiuj Client ID i Client Secret, dodaj Redirect `http://127.0.0.1:5577/discord/callback`,
   - kliknij **Zaloguj przez Discord** i zatwierdź okno **Autoryzuj** w aplikacji Discord.
3. Widget sam przełączy się na widok „Moje konto”. Jeśli w ustawieniach widgetu jest też ID serwera,
   przyciskami **Serwer** / **Moje konto** przełączasz widoki.

Dane aplikacji i token zapisywane są tylko lokalnie (`music/discord_config.json`, `music/discord_token.json`).
Pomocnik odrzuca żądania od zwykłych stron internetowych, więc żadna strona nie odczyta Twoich powiadomień.

## Ograniczenia

- Widok „Serwer” w Edge Discord korzysta z publicznego widgetu serwera. Powiadomienia i sterowanie mikrofonem działają w widoku „Moje konto” (z pomocnikiem).
- Discord RPC pozwala czytać czat, ale nie pozwala wysyłać wiadomości, więc pole wiadomości w widgecie jest tylko informacyjne.
- Kamera, udostępnianie ekranu i soundboard to nowsze komendy Discord RPC; jeśli Twoja wersja Discorda ich nie obsługuje, przycisk nic nie zrobi.
- Po aktualizacji do tej wersji zaloguj się ponownie (kliknij „Zaloguj ponownie” przy czacie), żeby Discord nadał uprawnienie do czytania czatu.

---

# Wersje przeglądarkowe (bez iCUE)

Poniższe strony działają w zwykłej przeglądarce (np. na pełnym ekranie na Edge'u).

## Edge Dashboard: `index.html`

Samodzielna strona HTML (jeden plik, bez zależności) zaprojektowana pod ekran
Xeneon Edge 2560×720, obsługiwany dotykiem. Zawiera:

- **Zegar**: godzina, data po polsku, numer tygodnia, pasek postępu dnia
- **Kalendarz**: miesiąc z przewijaniem (‹ ›), dziś podświetlone
- **Pogoda**: aktualne warunki, prognoza godzinowa i 5-dniowa (Open-Meteo, bez klucza API, odświeżanie co 15 min)
- **Minutnik / Pomodoro**: 5/15/25/50 min, sygnał dźwiękowy na koniec
- **Zadania**: lista to-do zapisywana lokalnie

Układ dopasowuje się automatycznie: pełny ekran poziomo (5 kolumn),
pół ekranu (2 rzędy) i pionowo 720×2560.

## Konfiguracja (parametry URL)

| Parametr | Przykład | Opis |
|---|---|---|
| `city` | `?city=Kraków` | Miasto dla pogody (domyślnie Warszawa) |
| `lat`, `lon` | `?lat=50.06&lon=19.94&city=Kraków` | Dokładne współrzędne zamiast wyszukiwania |
| `lang` | `?lang=en-GB` | Język formatu dat |

## Jak uruchomić na Xeneon Edge

1. Udostępnij plik pod adresem URL, np. przez GitHub Pages tego repo:
   `https://<użytkownik>.github.io/github-slideshow/xeneon-edge/?city=Warszawa`
   (albo otwórz lokalnie `index.html`).
2. W iCUE → Xeneon Edge → dodaj widget **Strona WWW / URL** (iFrame) i wklej adres.
   Możesz też przeciągnąć okno przeglądarki na Edge i włączyć tryb pełnoekranowy (F11)
   lub tryb kiosku: `msedge --kiosk "URL" --edge-kiosk-type=fullscreen`.

---

# Discord: `discord.html`

Panel serwera Discord na cały ekran Edge'a:

- nazwa serwera, liczba osób online i na kanałach głosowych, przycisk **Dołącz**
- **kanały głosowe**: kto siedzi na którym kanale, ikonki wyciszenia/ogłuszenia
- **członkowie online**: avatar, status (online/zaraz wracam/nie przeszkadzać), w co gra; filtry *Wszyscy / W grze / Na głosowym*
- odświeżanie co 60 s (`?refresh=30` zmienia interwał, min. 30 s)

## Konfiguracja

1. Discord → **Ustawienia serwera → Widget → Włącz widget serwera** (opcjonalnie wybierz kanał zaproszenia, wtedy działa przycisk *Dołącz*).
2. Skopiuj **ID serwera** z tej samej strony.
3. Otwórz `discord.html?guild=TWOJE_ID`.

Bez `?guild=` strona działa w trybie demo z przykładowymi danymi.

> Strona korzysta z publicznego widgetu Discorda (`widget.json`), więc nie wymaga logowania ani bota,
> ale nie pokazuje wiadomości tekstowych i nie pozwala sterować własnym mikrofonem. To wymagałoby
> lokalnej aplikacji z Discord RPC.

---

# Muzyka: `music/`

Odtwarzacz „teraz gra” na cały ekran Edge'a: duża okładka, tytuł, wykonawca, album i źródło,
pasek postępu z przewijaniem dotykiem, przyciski losowo / poprzedni / odtwórz-pauza / następny / powtarzanie.
Tło i poświata dopasowują kolory do okładki. Gdy muzyka gra w kilku aplikacjach naraz,
w prawym górnym rogu można przełączać źródło.

Działa z każdą aplikacją obsługującą systemowe sterowanie multimediami Windows:
**Spotify, Apple Music, iTunes, TIDAL, Deezer, Amazon Music, YouTube Music / SoundCloud w przeglądarce**, foobar2000, VLC…

## Uruchomienie (Windows 10/11, Python 3.9+)

1. Zainstaluj Pythona z python.org (zaznacz *Add python.exe to PATH*).
2. Kliknij dwukrotnie `music/start.bat`. Zainstaluje zależności (`winrt-*`) i uruchomi pomocnika w tle.
3. W iCUE dodaj widget strony WWW z adresem **`http://localhost:5577/`**.

Autostart: skrót do `start.bat` wrzuć do folderu `shell:startup` (Win+R → `shell:startup`).

Pomocnik nasłuchuje tylko na `127.0.0.1` (niedostępny z sieci). Port zmienisz argumentem:
`python music_server.py 6000`. Jeśli strona jest otwierana z innego miejsca, podaj adres API:
`index.html?api=http://localhost:6000`.

Bez działającego pomocnika strona pokazuje tryb demo.
