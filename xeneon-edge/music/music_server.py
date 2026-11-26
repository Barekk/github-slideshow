"""Edge Helper (Edge Music) — lokalny pomocnik dla widgetow Xeneon Edge.

Czyta "teraz odtwarzane" z systemowego sterowania multimediami Windows
(System Media Transport Controls), więc działa z każdą aplikacją, która je
obsługuje: Spotify, Apple Music, iTunes, TIDAL, Deezer, przeglądarki
(YouTube Music, SoundCloud) itd.

Serwuje stronę widgetu i proste API, tylko na 127.0.0.1:
    GET  /             -> index.html (widget)
    GET  /api/state    -> JSON z aktualnym utworem
    GET  /art?v=...    -> okładka
    POST /api/cmd      -> {"cmd": "toggle|next|prev|shuffle|repeat|seek|select|volume|mute", "value": ...}
    GET  /api/discord  -> stan konta Discord (Discord RPC): profil, kanal glosowy, powiadomienia
    POST /api/discord  -> {"cmd": "config|login|logout|mute|deaf|leave|clear_notifications", "value": ...}
    GET  /discord      -> strona konfiguracji logowania do Discord

Zadania przyjmowane sa tylko z widgetu iCUE / localhosta (sprawdzanie Origin i Host),
zeby zwykle strony internetowe nie mogly odczytac powiadomien ani sterowac Discordem.

Uruchomienie:  pip install -r requirements.txt  &&  python music_server.py [port] [--selftest]
Wersja .exe (EdgeHelper.exe) budowana jest przez GitHub Actions (PyInstaller).
"""

import asyncio
import hashlib
import json
import os
import sys
import threading
import time
import urllib.request
import webbrowser
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from urllib.parse import urlparse

APP_VERSION = "1.3.0"
FROZEN = getattr(sys, "frozen", False)
HERE = os.path.dirname(os.path.abspath(__file__))
RES_DIR = getattr(sys, "_MEIPASS", HERE)            # pliki stron (w .exe: rozpakowane zasoby)
if FROZEN:
    DATA_DIR = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "EdgeHelper")
else:
    DATA_DIR = HERE
os.makedirs(DATA_DIR, exist_ok=True)
os.environ.setdefault("EDGE_DATA_DIR", DATA_DIR)
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
FLAGS = {a for a in sys.argv[1:] if a.startswith("--")}

# Program bez konsoli nie ma stdout/stderr - zapisujemy do pliku logu.
if sys.stdout is None or sys.stderr is None:
    _log = open(os.path.join(DATA_DIR, "log.txt"), "a", encoding="utf-8", buffering=1)
    sys.stdout = sys.stdout or _log
    sys.stderr = sys.stderr or _log

MEDIA_ERROR = None
try:
    from winrt.windows.media import MediaPlaybackAutoRepeatMode as Repeat
    from winrt.windows.media.control import (
        GlobalSystemMediaTransportControlsSessionManager as MediaManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    )
    from winrt.windows.storage.streams import DataReader
    MEDIA = True
except ImportError as e:  # poza Windows (albo bez pakietow winrt) - dziala tylko Discord
    MEDIA = False
    MEDIA_ERROR = f"winrt: {e}"
MEDIA_IMPORTED = MEDIA

import volume  # glosnosc systemu/aplikacji (opcjonalnie: wymaga pycaw)
from discord_rpc import DiscordRPC, RPCError

HOST = "127.0.0.1"
PORT = int(ARGS[0]) if ARGS else int(os.environ.get("EDGE_MUSIC_PORT", "5577"))

# Pętla asyncio w osobnym wątku — tam wykonują się wszystkie wywołania WinRT.
LOOP = asyncio.new_event_loop()
threading.Thread(target=LOOP.run_forever, daemon=True).start()


def run(coro, timeout=5):
    return asyncio.run_coroutine_threadsafe(coro, LOOP).result(timeout)


async def _init_manager():
    return await MediaManager.request_async()


MANAGER = None
if MEDIA:
    try:
        MANAGER = run(_init_manager(), timeout=15)
    except Exception as e:  # np. system bez obslugi sterowania multimediami
        MEDIA, MEDIA_ERROR = False, f"media: {e}"
DISCORD = DiscordRPC(LOOP)
LOOP.call_soon_threadsafe(lambda: LOOP.create_task(DISCORD.run()))
PREFERRED_APP = None          # wybrana ręcznie aplikacja (source_app_user_model_id)
ART = {"key": None, "id": None, "data": None, "type": "image/jpeg"}

APP_NAMES = [
    ("spotify", "Spotify"), ("applemusic", "Apple Music"), ("appleinc", "Apple Music"),
    ("itunes", "iTunes"), ("tidal", "TIDAL"), ("deezer", "Deezer"), ("amazon", "Amazon Music"),
    ("youtube", "YouTube Music"), ("soundcloud", "SoundCloud"), ("foobar", "foobar2000"),
    ("aimp", "AIMP"), ("vlc", "VLC"), ("zunemusic", "Media Player"), ("music.ui", "Media Player"),
    ("msedge", "Edge"), ("chrome", "Chrome"), ("firefox", "Firefox"), ("opera", "Opera"),
    ("brave", "Brave"), ("vivaldi", "Vivaldi"),
]


def app_name(aumid):
    low = (aumid or "").lower()
    for needle, name in APP_NAMES:
        if needle in low:
            return name
    base = (aumid or "").split("!")[-1].split("\\")[-1]
    return base[:-4] if base.lower().endswith(".exe") else (base or "Nieznane")


def sessions():
    if not MANAGER:
        return []
    try:
        return list(MANAGER.get_sessions())
    except Exception:
        return []


def pick_session():
    if not MANAGER:
        return None
    if PREFERRED_APP:
        for s in sessions():
            if s.source_app_user_model_id == PREFERRED_APP:
                return s
    return MANAGER.get_current_session()


async def read_thumbnail(ref):
    stream = await ref.open_read_async()
    size = int(stream.size)
    if size <= 0:
        return None, None
    reader = DataReader(stream.get_input_stream_at(0))
    await reader.load_async(size)
    try:
        buf = bytearray(size)
        reader.read_bytes(buf)
        data = bytes(buf)
    except TypeError:  # starsze wersje pywinrt zwracają tablicę
        data = bytes(reader.read_bytes(size))
    ctype = getattr(stream, "content_type", None) or "image/jpeg"
    return data, ctype


def _opt(value, default=None):
    """IReference<T> może przyjść jako None, wartość lub obiekt z .value."""
    if value is None:
        return default
    return getattr(value, "value", value)


async def get_state():
    s = pick_session()
    all_sessions = [{"id": x.source_app_user_model_id, "name": app_name(x.source_app_user_model_id)} for x in sessions()]
    if s is None:
        volume.CURRENT_APP.update(aumid="", name="")
        return {"active": False, "sessions": all_sessions, "volume": volume.state()}
    volume.CURRENT_APP.update(aumid=s.source_app_user_model_id or "", name=app_name(s.source_app_user_model_id))

    props = await s.try_get_media_properties_async()
    tl = s.get_timeline_properties()
    pb = s.get_playback_info()
    ctl = pb.controls
    playing = pb.playback_status == Status.PLAYING

    start = tl.start_time.total_seconds()
    end = tl.end_time.total_seconds() - start
    pos = tl.position.total_seconds() - start
    # Niektóre aplikacje (np. Spotify) rzadko aktualizują pozycję — dopełniamy upływ czasu.
    try:
        lag = (datetime.now(timezone.utc) - tl.last_updated_time).total_seconds()
        if playing and 0 <= lag < max(end, 1) + 5:
            pos += lag
    except Exception:
        pass
    if end > 0:
        pos = min(max(pos, 0), end)

    title, artist, album = props.title or "", props.artist or "", props.album_title or ""
    key = f"{s.source_app_user_model_id}|{title}|{artist}|{album}"
    if ART["key"] != key or ART["data"] is None:
        ART.update(key=key, id=None, data=None)
        if props.thumbnail is not None:
            try:
                data, ctype = await read_thumbnail(props.thumbnail)
                if data:
                    ART.update(data=data, type=ctype, id=hashlib.md5(data).hexdigest()[:12])
            except Exception:
                pass

    repeat = _opt(pb.auto_repeat_mode)
    repeat = {Repeat.NONE: "none", Repeat.TRACK: "track", Repeat.LIST: "list"}.get(repeat, "none") if repeat is not None else None

    return {
        "active": True,
        "app": s.source_app_user_model_id,
        "source": app_name(s.source_app_user_model_id),
        "title": title,
        "artist": artist or (props.album_artist or ""),
        "album": album,
        "playing": playing,
        "position": round(pos, 2),
        "duration": round(end, 2),
        "seekable": bool(ctl.is_playback_position_enabled) and end > 0,
        "shuffle": _opt(pb.is_shuffle_active),
        "repeat": repeat,
        "can": {
            "next": bool(ctl.is_next_enabled),
            "prev": bool(ctl.is_previous_enabled),
            "shuffle": bool(ctl.is_shuffle_enabled),
            "repeat": bool(ctl.is_repeat_enabled),
        },
        "art": f"/art?v={ART['id']}" if ART["id"] else None,
        "sessions": all_sessions,
        "volume": volume.state(),
    }


async def do_cmd(cmd, value=None):
    global PREFERRED_APP
    if cmd == "select":
        PREFERRED_APP = value or None
        return True
    if cmd in ("volume", "mute"):
        return volume.command(cmd, value)
    s = pick_session()
    if s is None:
        return False
    pb = s.get_playback_info()
    if cmd == "toggle":
        return await s.try_toggle_play_pause_async()
    if cmd == "next":
        return await s.try_skip_next_async()
    if cmd == "prev":
        return await s.try_skip_previous_async()
    if cmd == "shuffle":
        return await s.try_change_shuffle_active_async(not bool(_opt(pb.is_shuffle_active, False)))
    if cmd == "repeat":
        cur = _opt(pb.auto_repeat_mode, Repeat.NONE)
        nxt = {Repeat.NONE: Repeat.LIST, Repeat.LIST: Repeat.TRACK}.get(cur, Repeat.NONE)
        return await s.try_change_auto_repeat_mode_async(nxt)
    if cmd == "seek":
        start = s.get_timeline_properties().start_time.total_seconds()
        return await s.try_change_playback_position_async(int((float(value) + start) * 10_000_000))
    return False


WIDGETS_DIR = os.path.join(RES_DIR, "widgets") if FROZEN else os.path.join(HERE, "..", "icue", "dist")
BUNDLED_WIDGETS = ("edge-music.icuewidget", "edge-discord.icuewidget")
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"


def _autostart_command():
    if FROZEN:
        return f'"{sys.executable}"'
    pyw = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
    return f'"{pyw if os.path.exists(pyw) else sys.executable}" "{os.path.abspath(__file__)}"'


def autostart_enabled():
    if sys.platform != "win32":
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
            winreg.QueryValueEx(k, "EdgeHelper")
            return True
    except OSError:
        return False


def set_autostart(on):
    if sys.platform != "win32":
        return
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
        if on:
            winreg.SetValueEx(k, "EdgeHelper", 0, winreg.REG_SZ, _autostart_command())
        else:
            try:
                winreg.DeleteValue(k, "EdgeHelper")
            except OSError:
                pass


def app_info():
    widgets = sorted(f for f in os.listdir(WIDGETS_DIR) if f in BUNDLED_WIDGETS) if os.path.isdir(WIDGETS_DIR) else []
    return {"version": APP_VERSION, "frozen": FROZEN, "autostart": autostart_enabled(), "media": MEDIA,
            "media_error": MEDIA_ERROR, "volume": volume.AVAILABLE, "widgets": widgets, "data_dir": DATA_DIR}


async def _discord_snapshot():
    return DISCORD.snapshot()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, code, body, ctype="application/json; charset=utf-8", cache="no-store"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def _allowed(self):
        """Tylko widget iCUE / strony z localhosta; blokuje zwykle strony WWW i DNS rebinding."""
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]").lower()
        if host not in ("127.0.0.1", "localhost"):
            return False
        origin = (self.headers.get("Origin") or "").strip().lower()
        if not origin or origin == "null":
            return True
        u = urlparse(origin)
        if u.scheme in ("http", "https"):
            return u.hostname in ("127.0.0.1", "localhost")
        return True  # file://, qrc:// itp. (widget iCUE)

    def do_OPTIONS(self):
        if not self._allowed():
            return self._send(403, {"error": "forbidden"})
        self._send(204, b"")

    def _page(self, name):
        with open(os.path.join(RES_DIR, name), "rb") as f:
            return self._send(200, f.read(), "text/html; charset=utf-8")

    def _widget(self, name):
        path = os.path.join(WIDGETS_DIR, os.path.basename(name))
        if os.path.basename(name) not in BUNDLED_WIDGETS or not os.path.isfile(path):
            return self._send(404, {"error": "not found"})
        with open(path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Disposition", f'attachment; filename="{os.path.basename(name)}"')
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?")[0]
        if not self._allowed():
            return self._send(403, {"error": "forbidden"})
        try:
            if path in ("/discord", "/discord/"):
                return self._page("discord_setup.html")
            if path == "/discord/callback":
                return self._send(200, "<meta charset=utf-8><p>Edge Helper: mozesz zamknac to okno.</p>", "text/html; charset=utf-8")
            if path == "/api/discord":
                return self._send(200, run(_discord_snapshot()))
            if path in ("/", "/start"):
                return self._page("start.html")
            if path in ("/player", "/index.html"):
                return self._page("index.html")
            if path == "/api/app":
                return self._send(200, app_info())
            if path.startswith("/widgets/"):
                return self._widget(path[len("/widgets/"):])
            if path == "/api/state":
                return self._send(200, run(get_state()))
            if path == "/art":
                if ART["data"]:
                    return self._send(200, ART["data"], ART["type"], "max-age=86400")
                return self._send(404, {"error": "no art"})
            self._send(404, {"error": "not found"})
        except Exception as e:
            self._send(500, {"error": str(e)})

    def do_POST(self):
        path = self.path.split("?")[0]
        if not self._allowed():
            return self._send(403, {"error": "forbidden"})
        if path == "/api/discord":
            try:
                n = int(self.headers.get("Content-Length") or 0)
                req = json.loads(self.rfile.read(n) or b"{}")
                ok = run(DISCORD.command(req.get("cmd"), req.get("value")), timeout=15)
                return self._send(200, {"ok": bool(ok)})
            except RPCError as e:
                return self._send(400, {"error": str(e)})
            except Exception as e:
                return self._send(500, {"error": str(e)})
        if path == "/api/app":
            n = int(self.headers.get("Content-Length") or 0)
            req = json.loads(self.rfile.read(n) or b"{}")
            cmd = req.get("cmd")
            if cmd == "autostart":
                set_autostart(bool(req.get("value")))
            elif cmd == "quit":
                threading.Timer(0.3, os._exit, [0]).start()
            return self._send(200, app_info())
        if path != "/api/cmd":
            return self._send(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            req = json.loads(self.rfile.read(n) or b"{}")
            ok = run(do_cmd(req.get("cmd"), req.get("value")))
            self._send(200, {"ok": bool(ok)})
        except Exception as e:
            self._send(500, {"error": str(e)})


def selftest():
    """Sprawdzenie paczki (uzywane w GitHub Actions): importy, serwer, strony, widgety."""
    out, ok = [], True
    def check(name, cond, info=""):
        nonlocal ok
        ok = ok and bool(cond)
        out.append(f"{'OK  ' if cond else 'BLAD'} {name} {info}")
    check("winrt import", MEDIA_IMPORTED, MEDIA_ERROR or "")
    out.append(f"INFO media manager: {'OK' if MANAGER else MEDIA_ERROR}")
    check("pycaw import", volume.AVAILABLE)
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{PORT}"
    for path in ("/", "/player", "/discord", "/api/state", "/api/discord", "/api/app"):
        try:
            with urllib.request.urlopen(base + path, timeout=10) as r:
                check(path, r.status == 200, f"({len(r.read())} B)")
        except Exception as e:
            check(path, False, str(e))
    info = app_info()
    check("widgety w paczce", {"edge-music.icuewidget", "edge-discord.icuewidget"} <= set(info["widgets"]), ", ".join(info["widgets"]))
    with open(os.path.join(DATA_DIR, "selftest.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    print("\n".join(out))
    os._exit(0 if ok else 1)


if __name__ == "__main__":
    if "--selftest" in FLAGS:
        selftest()
    start_url = f"http://127.0.0.1:{PORT}/"
    try:
        server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError:
        # pomocnik juz dziala - pokazujemy jego strone i konczymy
        webbrowser.open(start_url)
        sys.exit(0)
    marker = os.path.join(DATA_DIR, "first_run_done")
    if not os.path.exists(marker) and "--no-browser" not in FLAGS:
        try:
            set_autostart(True)
        except Exception as e:
            print("autostart:", e)
        open(marker, "w").close()
        threading.Timer(1.0, webbrowser.open, [start_url]).start()
    print(f"Edge Helper {APP_VERSION}: {start_url}  |  dane: {DATA_DIR}  (Ctrl+C aby zakonczyc)")
    server.serve_forever()
