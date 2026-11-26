"""Glosnosc systemu i aplikacji (Windows Core Audio przez pycaw) dla pomocnika Edge Music.

Wszystkie wywolania COM wykonuje jeden watek roboczy: odswieza stan co ~0,4 s
i wykonuje polecenia z kolejki. Reszta serwera czyta tylko gotowy slownik STATE.

    STATE = {"system": {"level": 0-100, "muted": bool},
             "app": {"name": "Spotify", "level": 0-100, "muted": bool} lub None}
"""

import queue
import threading
import time

try:
    import comtypes
    from comtypes import CLSCTX_ALL
    from ctypes import POINTER, cast
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume
    AVAILABLE = True
except Exception:  # brak pycaw/comtypes albo nie-Windows
    AVAILABLE = False

STATE = {"system": None, "app": None}
CURRENT_APP = {"aumid": "", "name": ""}   # ustawiane przez serwer: aplikacja, ktora teraz gra
_QUEUE = queue.Queue()

# nazwa przyjazna -> fragmenty nazwy procesu
_PROCESS_HINTS = {
    "Spotify": ["spotify"], "Apple Music": ["applemusic"], "iTunes": ["itunes"], "TIDAL": ["tidal"],
    "Deezer": ["deezer"], "Amazon Music": ["amazon music", "amazonmusic"], "foobar2000": ["foobar2000"],
    "AIMP": ["aimp"], "VLC": ["vlc"], "Media Player": ["microsoft.media.player", "music.ui"],
    "Edge": ["msedge"], "Chrome": ["chrome"], "Firefox": ["firefox"], "Opera": ["opera"],
    "Brave": ["brave"], "Vivaldi": ["vivaldi"],
}


def _endpoint():
    dev = AudioUtilities.GetSpeakers()
    if hasattr(dev, "EndpointVolume"):          # nowsze pycaw
        return dev.EndpointVolume
    iface = dev.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
    return cast(iface, POINTER(IAudioEndpointVolume))


def _app_sessions():
    """Sesje audio nalezace do aplikacji, ktora teraz gra."""
    name, aumid = CURRENT_APP["name"], CURRENT_APP["aumid"].lower()
    hints = list(_PROCESS_HINTS.get(name, []))
    if not hints and name:
        hints = [name.lower().replace(" ", "")]
    if aumid.endswith(".exe"):
        hints.append(aumid.split("\\")[-1][:-4])
    if not hints:
        return []
    found = []
    for s in AudioUtilities.GetAllSessions():
        try:
            proc = s.Process.name().lower() if s.Process else ""
        except Exception:
            continue
        if proc and any(h in proc for h in hints):
            found.append(s)
    return found


def _refresh(ep):
    STATE["system"] = {"level": round(ep.GetMasterVolumeLevelScalar() * 100), "muted": bool(ep.GetMute())}
    app = None
    sess = _app_sessions()
    if sess:
        v = sess[0].SimpleAudioVolume
        app = {"name": CURRENT_APP["name"] or "Aplikacja", "level": round(v.GetMasterVolume() * 100), "muted": bool(v.GetMute())}
    STATE["app"] = app


def _apply(ep, cmd, target, level):
    if target == "app":
        for s in _app_sessions():
            v = s.SimpleAudioVolume
            if cmd == "volume":
                v.SetMasterVolume(max(0.0, min(1.0, level / 100.0)), None)
                if level > 0 and v.GetMute():
                    v.SetMute(0, None)
            elif cmd == "mute":
                v.SetMute(0 if v.GetMute() else 1, None)
    else:
        if cmd == "volume":
            ep.SetMasterVolumeLevelScalar(max(0.0, min(1.0, level / 100.0)), None)
            if level > 0 and ep.GetMute():
                ep.SetMute(0, None)
        elif cmd == "mute":
            ep.SetMute(0 if ep.GetMute() else 1, None)


def _worker():
    comtypes.CoInitialize()
    ep, last = None, 0.0
    while True:
        try:
            item = _QUEUE.get(timeout=0.1)
        except queue.Empty:
            item = None
        try:
            if ep is None:
                ep = _endpoint()
            if item:
                # przy przeciaganiu suwaka liczy sie tylko ostatnia wartosc
                while not _QUEUE.empty():
                    nxt = _QUEUE.get_nowait()
                    if nxt[0] == "volume" and item[0] == "volume" and nxt[1] == item[1]:
                        item = nxt
                    else:
                        _apply(ep, *item)
                        item = nxt
                _apply(ep, *item)
                last = 0.0
            if time.time() - last > 0.4:
                _refresh(ep)
                last = time.time()
        except Exception:
            ep = None           # np. zmiana urzadzenia audio - pobierz ponownie
            time.sleep(0.5)


def command(cmd, value):
    """cmd: 'volume' (value={'target': 'system'|'app', 'level': 0-100}) lub 'mute' (value={'target': ...})."""
    if not AVAILABLE:
        return False
    value = value or {}
    target = "app" if value.get("target") == "app" else "system"
    level = float(value.get("level", 0) or 0)
    _QUEUE.put((cmd, target, level))
    # od razu aktualizujemy stan, zeby interfejs nie "skakal"
    if cmd == "volume" and STATE.get(target):
        STATE[target] = dict(STATE[target], level=round(level), muted=False if level > 0 else STATE[target]["muted"])
    return True


def state():
    if not AVAILABLE or STATE["system"] is None:
        return None
    return {"system": STATE["system"], "app": STATE["app"]}


if AVAILABLE:
    threading.Thread(target=_worker, daemon=True).start()
