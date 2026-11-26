# Edge Dashboard: widget dla Corsair Xeneon Edge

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
