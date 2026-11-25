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
