"""Discord RPC dla pomocnika Edge: logowanie na wlasne konto przez aplikacje Discord na tym PC.

Uzywa oficjalnego lokalnego IPC Discorda (ten sam mechanizm co Stream Deck / Streamkit):
  - Windows: named pipe \\\\?\\pipe\\discord-ipc-N
  - Linux/macOS: gniazdo $XDG_RUNTIME_DIR/discord-ipc-N
Logowanie: komenda AUTHORIZE pokazuje w aplikacji Discord okno "Autoryzuj", kod wymieniany jest
na token OAuth2 (wymaga wlasnej aplikacji z Discord Developer Portal: Client ID + Client Secret).
Zakresy rpc.* dzialaja bez weryfikacji dla wlasciciela aplikacji, czyli dla Ciebie.

Wszystko dziala w petli asyncio pomocnika; serwer HTTP czyta tylko snapshot().
Konfiguracja i token zapisywane sa lokalnie obok skryptu (discord_config.json, discord_token.json).
"""

import asyncio
import json
import os
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("EDGE_DATA_DIR") or HERE      # w wersji .exe: %APPDATA%\EdgeHelper
CONFIG_PATH = os.path.join(DATA_DIR, "discord_config.json")
TOKEN_PATH = os.path.join(DATA_DIR, "discord_token.json")
TOKEN_URL = os.environ.get("EDGE_DISCORD_TOKEN_URL", "https://discord.com/api/oauth2/token")
DEFAULT_REDIRECT = "http://127.0.0.1:5577/discord/callback"
BASE_SCOPES = ["rpc", "identify", "rpc.voice.read", "rpc.voice.write", "rpc.notifications.read"]
# czytanie czatu + kamera/udostepnianie ekranu (gdyby Discord odrzucil ktorys zakres, logujemy sie z BASE_SCOPES)
SCOPES = BASE_SCOPES + ["messages.read", "rpc.video.write", "rpc.screenshare.write"]
VOICE_TYPES = (2, 13)          # kanal glosowy, scena
TEXT_TYPES = (0, 5)            # kanal tekstowy, ogloszenia
MAX_MESSAGES = 40

OP_HANDSHAKE, OP_FRAME, OP_CLOSE, OP_PING, OP_PONG = 0, 1, 2, 3, 4
MAX_NOTIFICATIONS = 8


class RPCError(Exception):
    def __init__(self, code, message):
        super().__init__(f"{message} ({code})")
        self.code = code


def _load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _save(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f)
    try:
        os.chmod(path, 0o600)
    except Exception:
        pass


def _remove(path):
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def _ipc_paths():
    if sys.platform == "win32":
        return [rf"\\?\pipe\discord-ipc-{i}" for i in range(10)]
    base = os.environ.get("EDGE_DISCORD_IPC_DIR") or os.environ.get("XDG_RUNTIME_DIR") or os.environ.get("TMPDIR") or "/tmp"
    dirs = [base, os.path.join(base, "app", "com.discordapp.Discord"), os.path.join(base, "snap.discord")]
    return [os.path.join(d, f"discord-ipc-{i}") for d in dirs for i in range(10)]


def _avatar(user):
    uid, av = user.get("id"), user.get("avatar")
    if uid and av:
        return f"https://cdn.discordapp.com/avatars/{uid}/{av}.png?size=128"
    return None


def _post_token(form):
    """Wymiana kodu / odswiezenie tokenu (blokujace - wywolywane w executorze)."""
    req = urllib.request.Request(
        TOKEN_URL, data=urllib.parse.urlencode(form).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "EdgeHelper (local, 1.0)"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode("utf-8"))
            msg = body.get("error_description") or body.get("error") or str(body)
        except Exception:
            msg = f"HTTP {e.code}"
        raise RPCError(e.code, f"Discord odrzucil logowanie: {msg}")


class _Proto(asyncio.Protocol):
    def __init__(self, owner):
        self.owner, self.buf, self.transport = owner, b"", None

    def connection_made(self, transport):
        self.transport = transport

    def data_received(self, data):
        self.buf += data
        while len(self.buf) >= 8:
            op, ln = struct.unpack("<ii", self.buf[:8])
            if len(self.buf) < 8 + ln:
                break
            payload, self.buf = self.buf[8:8 + ln], self.buf[8 + ln:]
            try:
                msg = json.loads(payload.decode("utf-8"))
            except Exception:
                continue
            self.owner._on_frame(self, op, msg)

    def connection_lost(self, exc):
        self.owner._on_lost(self)


class DiscordRPC:
    def __init__(self, loop):
        self.loop = loop
        self.cfg = _load(CONFIG_PATH, {})
        self.token = _load(TOKEN_PATH, None)
        self.proto = None
        self.pending = {}
        self.ready = None
        self.closed = None
        self.wake = None
        self.status = "starting"
        self.error = None
        self.user = None
        self.settings = {"mute": False, "deaf": False}
        self.channel = None            # {"id","name","guild_id","guild"}
        self.members = {}              # user_id -> member
        self.speaking = set()
        self.notifications = []
        self.guild_names = {}
        self._sub_channel = None
        self.scopes = []
        self.guilds = []               # [{"id","name","icon"}]
        self.guild_id = None           # przegladany serwer
        self.channels = []             # kanaly przegladanego serwera [{"id","name","type"}]
        self.chan_members = {}         # channel_id -> [member] (pozostale kanaly glosowe)
        self.chat = None               # {"id","name","messages":[...]}
        self._sub_chat = None
        self.chat_error = None
        self.joined_at = None
        self.sounds = None
        self.sounds_error = None
        self.prefs = dict(self.cfg.get("prefs") or {})
        self._poll_task = None

    # ---------- stan dla HTTP ----------
    def snapshot(self):
        me = (self.user or {}).get("id")
        members = [dict(m, speaking=uid in self.speaking, me=uid == me) for uid, m in self.members.items()]
        members.sort(key=lambda m: (m["name"] or "").lower())
        cur = self.channel["id"] if self.channel else None
        chans = []
        for c in self.channels:
            item = dict(c)
            if c["type"] in VOICE_TYPES:
                item["members"] = [{"id": m["id"], "name": m["name"], "avatar": m["avatar"], "mute": m["mute"], "deaf": m["deaf"],
                                    "speaking": m["speaking"]} for m in members] if c["id"] == cur else self.chan_members.get(c["id"], [])
            chans.append(item)
        return {
            "status": self.status,
            "error": self.error,
            "configured": bool(self.cfg.get("client_id") and self.cfg.get("client_secret")),
            "client_id": self.cfg.get("client_id", ""),
            "redirect_uri": self.cfg.get("redirect_uri") or DEFAULT_REDIRECT,
            "user": self.user,
            "settings": self.settings,
            "voice": dict(self.channel, members=members, joined_at=self.joined_at) if self.channel else None,
            "notifications": self.notifications,
            "guilds": self.guilds,
            "guild_id": self.guild_id,
            "channels": chans,
            "chat": self.chat,
            "chat_error": self.chat_error,
            "sounds": self.sounds,
            "sounds_error": self.sounds_error,
            "now": int(time.time()),
        }

    # ---------- petla glowna ----------
    async def run(self):
        self.wake = asyncio.Event()
        while True:
            if not self.cfg.get("client_id"):
                self.status = "not_configured"
                await self._sleep(5)
                continue
            try:
                await self._connect()
            except (OSError, asyncio.TimeoutError, RPCError) as e:
                self.status = "no_discord" if isinstance(e, (OSError, asyncio.TimeoutError)) else "error"
                self.error = None if self.status == "no_discord" else str(e)
                self._reset_voice()
                await self._sleep(5)
                continue
            try:
                await self._session()
            except Exception as e:  # noqa: BLE001 - pokazujemy blad w widgecie
                self.status, self.error = "error", str(e)
            finally:
                self._close()
                self._reset_voice()
            await self._sleep(3)

    async def _sleep(self, t):
        try:
            await asyncio.wait_for(self.wake.wait(), t)
        except asyncio.TimeoutError:
            pass
        self.wake.clear()

    def _reset_voice(self):
        self.channel, self.members, self.speaking, self._sub_channel = None, {}, set(), None

    # ---------- polaczenie IPC ----------
    async def _connect(self):
        last = None
        for path in _ipc_paths():
            try:
                if sys.platform == "win32":
                    _, proto = await self.loop.create_pipe_connection(lambda: _Proto(self), path)
                else:
                    if not os.path.exists(path):
                        continue
                    _, proto = await self.loop.create_unix_connection(lambda: _Proto(self), path)
                break
            except OSError as e:
                last = e
        else:
            raise last or OSError("Discord nie dziala")
        self.proto = proto
        self.closed = asyncio.Event()
        self.ready = self.loop.create_future()
        self._send(OP_HANDSHAKE, {"v": 1, "client_id": str(self.cfg["client_id"])})
        await asyncio.wait_for(self.ready, 10)

    def _send(self, op, payload):
        data = json.dumps(payload).encode("utf-8")
        self.proto.transport.write(struct.pack("<ii", op, len(data)) + data)

    def _close(self):
        if self.proto and self.proto.transport:
            try:
                self.proto.transport.close()
            except Exception:
                pass
        self.proto = None

    def _on_lost(self, proto):
        if proto is not self.proto and self.proto is not None:
            return
        err = RPCError(0, "Polaczenie z Discord zostalo przerwane")
        if self.ready and not self.ready.done():
            self.ready.set_exception(err)
        for fut in self.pending.values():
            if not fut.done():
                fut.set_exception(err)
        self.pending.clear()
        if self.closed:
            self.closed.set()

    def _on_frame(self, proto, op, msg):
        if op == OP_PING:
            self._send(OP_PONG, msg)
            return
        if op == OP_CLOSE:
            err = RPCError(msg.get("code", 0), msg.get("message", "Discord zamknal polaczenie"))
            if self.ready and not self.ready.done():
                self.ready.set_exception(err)
            self.error = str(err)
            proto.transport.close()
            return
        cmd, evt, data = msg.get("cmd"), msg.get("evt"), msg.get("data") or {}
        if cmd == "DISPATCH" and evt == "READY":
            if self.ready and not self.ready.done():
                self.ready.set_result(data)
            return
        nonce = msg.get("nonce")
        if nonce and nonce in self.pending:
            fut = self.pending.pop(nonce)
            if fut.done():
                return
            if evt == "ERROR":
                fut.set_exception(RPCError(data.get("code", 0), data.get("message", "Blad Discord RPC")))
            else:
                fut.set_result(data)
            return
        if cmd == "DISPATCH":
            self._on_event(evt, data)

    async def call(self, cmd, args=None, evt=None, timeout=10):
        if not self.proto:
            raise RPCError(0, "Brak polaczenia z Discord")
        nonce = str(uuid.uuid4())
        fut = self.loop.create_future()
        self.pending[nonce] = fut
        msg = {"cmd": cmd, "args": args or {}, "nonce": nonce}
        if evt:
            msg["evt"] = evt
        self._send(OP_FRAME, msg)
        try:
            return await asyncio.wait_for(fut, timeout)
        finally:
            self.pending.pop(nonce, None)

    # ---------- sesja / logowanie ----------
    async def _session(self):
        self.error = None
        if self.token:
            try:
                await self._authenticate()
            except Exception as e:  # noqa: BLE001
                self.error = f"Zaloguj sie ponownie ({e})"
                self.token = None
                _remove(TOKEN_PATH)
        if self.status != "connected":
            self.status = "needs_login"
        await self.closed.wait()

    async def _token_valid(self):
        if not self.token:
            return False
        if self.token.get("expires_at", 0) - time.time() > 120:
            return True
        if not self.token.get("refresh_token"):
            return False
        data = await self.loop.run_in_executor(None, _post_token, {
            "client_id": self.cfg["client_id"], "client_secret": self.cfg.get("client_secret", ""),
            "grant_type": "refresh_token", "refresh_token": self.token["refresh_token"]})
        self._store_token(data)
        return True

    def _store_token(self, data):
        data["expires_at"] = time.time() + int(data.get("expires_in", 604800))
        self.token = data
        _save(TOKEN_PATH, data)

    async def _authenticate(self):
        if not await self._token_valid():
            raise RPCError(0, "token wygasl")
        data = await self.call("AUTHENTICATE", {"access_token": self.token["access_token"]})
        self.scopes = data.get("scopes") or []
        self.chat_error = None if "messages.read" in self.scopes else "Zaloguj się ponownie, żeby włączyć czat."
        u = data.get("user") or {}
        self.user = {"id": u.get("id"), "name": u.get("global_name") or u.get("username"),
                     "username": u.get("username"), "avatar": _avatar(u)}
        self.status, self.error = "connected", None
        await self._setup()

    async def login(self):
        if self.status not in ("needs_login", "error", "connected") or not self.proto:
            return
        if not self.cfg.get("client_secret"):
            self.status, self.error = "error", "Brak Client Secret w konfiguracji"
            return
        self.status, self.error = "authorizing", None
        try:
            try:
                data = await self.call("AUTHORIZE", {"client_id": str(self.cfg["client_id"]), "scopes": SCOPES}, timeout=180)
            except RPCError as e:
                if "scope" not in str(e).lower():
                    raise
                data = await self.call("AUTHORIZE", {"client_id": str(self.cfg["client_id"]), "scopes": BASE_SCOPES}, timeout=180)
            tok = await self.loop.run_in_executor(None, _post_token, {
                "client_id": self.cfg["client_id"], "client_secret": self.cfg["client_secret"],
                "grant_type": "authorization_code", "code": data["code"],
                "redirect_uri": self.cfg.get("redirect_uri") or DEFAULT_REDIRECT})
            self._store_token(tok)
            await self._authenticate()
        except Exception as e:  # noqa: BLE001
            self.status, self.error = "needs_login", str(e)

    async def _setup(self):
        for evt in ("VOICE_CHANNEL_SELECT", "VOICE_SETTINGS_UPDATE", "NOTIFICATION_CREATE"):
            try:
                await self.call("SUBSCRIBE", evt=evt)
            except RPCError:
                pass
        try:
            s = await self.call("GET_VOICE_SETTINGS")
            self.settings = {"mute": bool(s.get("mute")), "deaf": bool(s.get("deaf"))}
        except RPCError:
            pass
        await self._load_channel()
        if self._poll_task:
            self._poll_task.cancel()
        self._poll_task = self.loop.create_task(self._poller())

    # ---------- serwery, kanaly, czat ----------
    async def _poller(self):
        tick = 0
        while self.proto and self.status == "connected":
            try:
                if tick % 12 == 0:
                    await self._load_guilds()
                if tick % 6 == 0:
                    await self._load_channels()
                await self._load_voice_members()
                if self.chat is None and not self.chat_error:
                    await self._select_chat(None)
            except RPCError:
                pass
            except asyncio.CancelledError:
                return
            tick += 1
            await asyncio.sleep(5)

    async def _load_guilds(self):
        data = await self.call("GET_GUILDS")
        self.guilds = [{"id": g.get("id"), "name": g.get("name"), "icon": g.get("icon_url")} for g in data.get("guilds") or []]
        if not self.guild_id and self.guilds:
            self.guild_id = (self.channel or {}).get("guild_id") or self.prefs.get("guild") or self.guilds[0]["id"]

    async def _load_channels(self):
        if not self.guild_id:
            return
        data = await self.call("GET_CHANNELS", {"guild_id": self.guild_id})
        self.channels = [{"id": c.get("id"), "name": c.get("name"), "type": c.get("type")}
                         for c in data.get("channels") or [] if c.get("type") in VOICE_TYPES + TEXT_TYPES]

    async def _load_voice_members(self):
        cur = self.channel["id"] if self.channel else None
        found = {}
        for c in [c for c in self.channels if c["type"] in VOICE_TYPES][:20]:
            if c["id"] == cur:
                continue
            try:
                ch = await self.call("GET_CHANNEL", {"channel_id": c["id"]})
            except RPCError:
                continue
            found[c["id"]] = [dict(self._member(vs)[1], speaking=False) for vs in ch.get("voice_states") or []]
        self.chan_members = found

    def _message(self, m):
        a = m.get("author") or {}
        content = m.get("content") or ""
        for u in m.get("mentions") or []:
            name = "@" + (u.get("global_name") or u.get("username") or "")
            content = content.replace(f"<@{u.get('id')}>", name).replace(f"<@!{u.get('id')}>", name)
        if not content and (m.get("attachments") or m.get("embeds")):
            content = "📎 załącznik"
        me = (self.user or {}).get("id")
        return {"id": m.get("id"), "author": m.get("nick") or a.get("global_name") or a.get("username") or "?",
                "avatar": _avatar(a), "color": m.get("author_color"), "time": m.get("timestamp"),
                "content": content[:600], "mention": any(u.get("id") == me for u in m.get("mentions") or [])}

    async def _chat_subs(self, channel_id, sub):
        cmd = "SUBSCRIBE" if sub else "UNSUBSCRIBE"
        for evt in ("MESSAGE_CREATE", "MESSAGE_UPDATE", "MESSAGE_DELETE"):
            try:
                await self.call(cmd, {"channel_id": channel_id}, evt=evt)
            except RPCError:
                pass

    async def _select_chat(self, channel_id):
        if not channel_id:
            texts = [c for c in self.channels if c["type"] in TEXT_TYPES]
            pref = (self.prefs.get("chat") or {}).get(self.guild_id or "")
            channel_id = pref if any(c["id"] == pref for c in texts) else (texts[0]["id"] if texts else None)
        if not channel_id:
            return
        if self._sub_chat and self._sub_chat != channel_id:
            await self._chat_subs(self._sub_chat, False)
            self._sub_chat = None
        try:
            ch = await self.call("GET_CHANNEL", {"channel_id": channel_id})
        except RPCError as e:
            self.chat_error = f"Nie można odczytać kanału: {e}"
            return
        msgs = [self._message(m) for m in ch.get("messages") or []]
        self.chat = {"id": channel_id, "name": ch.get("name") or "", "topic": ch.get("topic") or "", "messages": msgs[-MAX_MESSAGES:]}
        if self._sub_chat != channel_id:
            await self._chat_subs(channel_id, True)
            self._sub_chat = channel_id

    async def _refresh_guild(self):
        try:
            await self._load_channels()
            await self._select_chat(None)
            await self._load_voice_members()
        except RPCError:
            pass

    def _save_prefs(self):
        self.cfg["prefs"] = self.prefs
        _save(CONFIG_PATH, self.cfg)

    # ---------- kanal glosowy ----------
    def _member(self, vs):
        u = vs.get("user") or {}
        st = vs.get("voice_state") or {}
        return u.get("id"), {
            "id": u.get("id"),
            "name": vs.get("nick") or u.get("global_name") or u.get("username") or "?",
            "avatar": _avatar(u),
            "mute": bool(st.get("mute") or st.get("self_mute") or st.get("suppress")),
            "deaf": bool(st.get("deaf") or st.get("self_deaf")),
            "volume": vs.get("volume", 100),
        }

    async def _voice_subs(self, channel_id, sub):
        cmd = "SUBSCRIBE" if sub else "UNSUBSCRIBE"
        for evt in ("VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE", "SPEAKING_START", "SPEAKING_STOP"):
            try:
                await self.call(cmd, {"channel_id": channel_id}, evt=evt)
            except RPCError:
                pass

    async def _load_channel(self):
        try:
            ch = await self.call("GET_SELECTED_VOICE_CHANNEL")
        except RPCError:
            ch = None
        if self._sub_channel and (not ch or ch.get("id") != self._sub_channel):
            await self._voice_subs(self._sub_channel, False)
            self._sub_channel = None
        if not ch:
            self._reset_voice()
            self.joined_at = None
            return
        gid = ch.get("guild_id")
        if not self.channel or self.channel.get("id") != ch.get("id"):
            self.joined_at = int(time.time())
            if gid and gid != self.guild_id:
                self.guild_id, self.chat, self.channels = gid, None, []
                self.loop.create_task(self._refresh_guild())
        if gid and gid not in self.guild_names:
            try:
                g = await self.call("GET_GUILD", {"guild_id": gid})
                self.guild_names[gid] = g.get("name")
            except RPCError:
                self.guild_names[gid] = None
        self.channel = {"id": ch.get("id"), "name": ch.get("name") or "Rozmowa", "guild_id": gid,
                        "guild": self.guild_names.get(gid) if gid else "Rozmowa prywatna"}
        self.members = dict(self._member(vs) for vs in ch.get("voice_states") or [])
        self.speaking = set()
        if self._sub_channel != ch.get("id"):
            await self._voice_subs(ch.get("id"), True)
            self._sub_channel = ch.get("id")

    def _on_event(self, evt, data):
        if evt == "VOICE_CHANNEL_SELECT":
            self.loop.create_task(self._load_channel())
        elif evt in ("VOICE_STATE_CREATE", "VOICE_STATE_UPDATE"):
            uid, m = self._member(data)
            if uid:
                self.members[uid] = m
        elif evt == "VOICE_STATE_DELETE":
            uid = (data.get("user") or {}).get("id")
            self.members.pop(uid, None)
            self.speaking.discard(uid)
        elif evt == "SPEAKING_START":
            self.speaking.add(data.get("user_id"))
        elif evt == "SPEAKING_STOP":
            self.speaking.discard(data.get("user_id"))
        elif evt == "VOICE_SETTINGS_UPDATE":
            self.settings = {"mute": bool(data.get("mute")), "deaf": bool(data.get("deaf"))}
        elif evt in ("MESSAGE_CREATE", "MESSAGE_UPDATE", "MESSAGE_DELETE"):
            if not self.chat or data.get("channel_id") != self.chat["id"]:
                return
            msg = data.get("message") or {}
            msgs = self.chat["messages"]
            if evt == "MESSAGE_DELETE":
                self.chat["messages"] = [m for m in msgs if m["id"] != msg.get("id")]
            elif evt == "MESSAGE_UPDATE":
                self.chat["messages"] = [self._message(msg) if m["id"] == msg.get("id") else m for m in msgs]
            else:
                msgs.append(self._message(msg))
                del msgs[:-MAX_MESSAGES]
        elif evt == "NOTIFICATION_CREATE":
            self.notifications.insert(0, {
                "title": data.get("title") or "", "body": data.get("body") or "",
                "icon": data.get("icon_url"), "time": int(time.time())})
            del self.notifications[MAX_NOTIFICATIONS:]

    # ---------- polecenia z widgetu / strony konfiguracji ----------
    async def command(self, cmd, value=None):
        value = value or {}
        if cmd == "config":
            cid = str(value.get("client_id", "")).strip()
            secret = str(value.get("client_secret", "")).strip()
            if not cid.isdigit():
                raise RPCError(0, "Client ID to sam numer (cyfry)")
            changed = cid != self.cfg.get("client_id")
            self.cfg = {"client_id": cid, "client_secret": secret or self.cfg.get("client_secret", ""),
                        "redirect_uri": str(value.get("redirect_uri") or DEFAULT_REDIRECT).strip()}
            _save(CONFIG_PATH, self.cfg)
            if changed:
                self.token = None
                _remove(TOKEN_PATH)
            self._close()
            self.wake.set()
            return True
        if cmd == "login":
            self.loop.create_task(self.login())
            return True
        if cmd == "logout":
            self.token, self.user = None, None
            self.guilds, self.channels, self.chan_members, self.chat, self.guild_id = [], [], {}, None, None
            _remove(TOKEN_PATH)
            self.status = "needs_login"
            self._close()           # Discord nie ma "wyloguj" w RPC - zaczynamy nowe polaczenie
            self.wake.set()
            return True
        if cmd == "clear_notifications":
            self.notifications = []
            return True
        if self.status != "connected":
            raise RPCError(0, "Najpierw zaloguj sie do Discord")
        if cmd == "mute":
            s = await self.call("SET_VOICE_SETTINGS", {"mute": not self.settings.get("mute")})
            self.settings = {"mute": bool(s.get("mute")), "deaf": bool(s.get("deaf"))}
            return True
        if cmd == "deaf":
            s = await self.call("SET_VOICE_SETTINGS", {"deaf": not self.settings.get("deaf")})
            self.settings = {"mute": bool(s.get("mute")), "deaf": bool(s.get("deaf"))}
            return True
        if cmd == "leave":
            await self.call("SELECT_VOICE_CHANNEL", {"channel_id": None})
            return True
        if cmd == "join":
            await self.call("SELECT_VOICE_CHANNEL", {"channel_id": str(value.get("channel_id")), "force": True}, timeout=15)
            return True
        if cmd == "guild":
            self.guild_id = str(value.get("guild_id"))
            self.prefs["guild"] = self.guild_id
            self._save_prefs()
            self.chat, self.channels, self.chan_members, self.sounds = None, [], {}, None
            await self._refresh_guild()
            return True
        if cmd == "chat":
            cid = str(value.get("channel_id"))
            self.prefs.setdefault("chat", {})[self.guild_id or ""] = cid
            self._save_prefs()
            await self._select_chat(cid)
            return True
        if cmd == "user_volume":
            vol = max(0, min(200, int(value.get("volume", 100))))
            await self.call("SET_USER_VOICE_SETTINGS", {"user_id": str(value.get("user_id")), "volume": vol})
            uid = str(value.get("user_id"))
            if uid in self.members:
                self.members[uid]["volume"] = vol
            return True
        if cmd == "video":
            await self.call("TOGGLE_VIDEO")
            return True
        if cmd == "screenshare":
            await self.call("TOGGLE_SCREENSHARE")
            return True
        if cmd == "sounds":
            try:
                data = await self.call("GET_SOUNDBOARD_SOUNDS")
                items = data if isinstance(data, list) else (data.get("sounds") or [])
                self.sounds = [{"id": x.get("sound_id"), "name": x.get("name"), "emoji": x.get("emoji_name"),
                                "guild_id": x.get("guild_id")} for x in items if x.get("available", True)]
                self.sounds_error = None
            except RPCError as e:
                self.sounds, self.sounds_error = [], f"Soundboard niedostępny: {e}"
            return True
        if cmd == "play_sound":
            args = {"sound_id": str(value.get("sound_id"))}
            if value.get("guild_id"):
                args["guild_id"] = str(value.get("guild_id"))
            await self.call("PLAY_SOUNDBOARD_SOUND", args)
            return True
        raise RPCError(0, f"Nieznane polecenie: {cmd}")
