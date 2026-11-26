/* Edge Discord - widok "Moje konto" (uklad jak klient Discord: serwery, kanaly, rozmowa, czat, pasek sterowania).
   Dane z pomocnika Edge Helper (music_server.py) na http://127.0.0.1:5577, ktory laczy sie z aplikacja
   Discord na PC przez oficjalne Discord RPC (logowanie oknem "Autoryzuj" w Discordzie).
   Bez pomocnika widget dziala jak dotad (publiczny widget serwera). */

(function () {
  var HELPER = 'http://127.0.0.1:5577';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('edgeDc.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('edgeDc.' + k, JSON.stringify(v)); } catch (e) {} }
  };
  var IC = {
    mute: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a4 4 0 0 0-4 4v1.6l8 8V6a4 4 0 0 0-4-4zM3.7 2.3 2.3 3.7 8 9.4V11a4 4 0 0 0 5.9 3.5l1.5 1.5A6 6 0 0 1 6 11H4a8 8 0 0 0 7 7.9V22h2v-3.1a7.9 7.9 0 0 0 3.8-1.5l3.5 3.5 1.4-1.4L3.7 2.3zM18 11h2a8 8 0 0 1-1 3.9l-1.5-1.5c.3-.8.5-1.6.5-2.4z"/></svg>',
    deaf: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.7 2.3 2.3 3.7l2.1 2.1A9.9 9.9 0 0 0 2 12v6a3 3 0 0 0 3 3h2v-8H4a8 8 0 0 1 1.8-5.8l12.5 12.5A3 3 0 0 1 17 20h-1v1h1a3 3 0 0 0 2.3-1.1l1 1 1.4-1.4L3.7 2.3zM12 2a9.9 9.9 0 0 0-5.3 1.5l1.5 1.5A8 8 0 0 1 20 12v.2l2 2V12A10 10 0 0 0 12 2z"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.4 3.2A1 1 0 0 1 13 4v16a1 1 0 0 1-1.6.8L6.7 17H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.7l4.7-3.8zM15.5 8.5a5 5 0 0 1 0 7l-1.4-1.4a3 3 0 0 0 0-4.2l1.4-1.4z"/></svg>',
    logo: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M19.6 5.3A17.6 17.6 0 0 0 15.3 4l-.5 1.1a16.3 16.3 0 0 0-5 0L9.3 4a17.5 17.5 0 0 0-4.4 1.3C2.2 9.4 1.4 13.4 1.8 17.3a17.7 17.7 0 0 0 5.4 2.7l1.1-1.8a11.4 11.4 0 0 1-1.8-.9l.4-.3a12.6 12.6 0 0 0 10.8 0l.4.3c-.6.3-1.2.6-1.8.9l1.1 1.8a17.6 17.6 0 0 0 5.4-2.7c.5-4.6-.8-8.5-3.2-12z"/></svg>'
  };
  var PALETTE = ['#5865f2', '#eb459e', '#3ba55c', '#faa61a', '#ed4245', '#9b59b6', '#1abc9c', '#e67e22'];
  var colorFor = function (s) { var n = 0; String(s).split('').forEach(function (c) { n += c.charCodeAt(0); }); return PALETTE[n % PALETTE.length]; };
  var NAME_COLORS = ['#7aa2ff', '#b48cff', '#ff9ab0', '#9ad0ff', '#7ee0b5', '#ffc46b'];
  var nameColor = function (s) { var n = 0; String(s).split('').forEach(function (c) { n += c.charCodeAt(0); }); return NAME_COLORS[n % NAME_COLORS.length]; };
  var initial = function (s) { return esc((String(s || '?').replace(/[^\p{L}\p{N}]/gu, '') || '?').charAt(0).toUpperCase()); };

  function avatar(name, url) {
    var img = url ? '<img src="' + esc(url) + '" alt="" style="position:absolute;inset:0" onerror="this.remove()">' : '';
    return '<div class="av"><div class="ini" style="background:' + colorFor(name) + '">' + initial(name) + '</div>' + img + '</div>';
  }
  /* ustawia innerHTML tylko gdy sie zmienil (bez migotania obrazkow i bez gubienia przewiniecia) */
  function setHTML(el, html) { if (el._h !== html) { el._h = html; el.innerHTML = html; return true; } return false; }
  function hhmm(iso) { var d = new Date(iso); return isNaN(d) ? '' : String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function dur(s) { s = Math.max(0, s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0'); }

  var helperOk = false, fails = 0, st = null, holdSettings = 0, volOverride = {}, toastDismissed = 0, clockSkew = 0;
  var view = store.get('view', 'acct');

  function guildSet() { return String(typeof edgeProp === 'function' ? edgeProp('guildId', '') : '').replace(/\D/g, '') !== ''; }
  function applyView() {
    var g = guildSet();
    document.body.classList.toggle('acct-mode', helperOk && (view === 'acct' || !g));
    $('toServer').hidden = !g;
    $('toAcct').hidden = !helperOk;
  }
  $('toServer').addEventListener('click', function () { view = 'server'; store.set('view', view); applyView(); });
  $('toAcct').addEventListener('click', function () { view = 'acct'; store.set('view', view); applyView(); });

  function post(cmd, value) {
    return fetch(HELPER + '/api/discord', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: cmd, value: value }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j; }); });
  }

  var MSG = {
    starting: 'Łączenie z Discord…',
    not_configured: 'Skonfiguruj logowanie: na komputerze otwórz <b>127.0.0.1:5577/discord</b> i wykonaj 3 proste kroki.',
    no_discord: 'Uruchom aplikację <b>Discord</b> na komputerze.',
    needs_login: 'Zaloguj się na swoje konto Discord. Na komputerze pojawi się okno <b>Autoryzuj</b>.',
    authorizing: 'Zatwierdź okno <b>Autoryzuj</b> w aplikacji Discord na komputerze…',
    error: 'Coś poszło nie tak.'
  };
  var LOGIN_BTN = '<button class="join" data-act="login">' + IC.logo + ' Zaloguj przez Discord</button>';

  /* ---------- rysowanie ---------- */
  function render() {
    applyView();
    if (!st) return;
    var on = st.status === 'connected';
    $('dc').classList.toggle('off', !on);
    var me = st.user || {};

    // serwery
    var voiceGuild = st.voice && st.voice.guild_id;
    setHTML($('dcGuilds'), on ? (st.guilds || []).map(function (g) {
      return '<button class="g' + (g.id === st.guild_id ? ' sel' : '') + (g.id === voiceGuild ? ' voice' : '') + '" data-act="guild" data-id="' + esc(g.id) + '" title="' + esc(g.name) + '" style="background:' + colorFor(g.name) + '">' +
        initial(g.name) + (g.icon ? '<img src="' + esc(g.icon) + '" alt="" onerror="this.remove()">' : '') + '</button>';
    }).join('') : '');

    // kanaly
    var guild = (st.guilds || []).filter(function (g) { return g.id === st.guild_id; })[0];
    $('dcGuildName').textContent = on ? (guild ? guild.name : (st.voice && st.voice.guild) || 'Discord') : 'Discord';
    var chans = on ? (st.channels || []) : [];
    var voice = chans.filter(function (c) { return c.type === 2 || c.type === 13; });
    var text = chans.filter(function (c) { return c.type === 0 || c.type === 5; });
    var curId = st.voice ? st.voice.id : null, chatId = st.chat ? st.chat.id : null;
    setHTML($('dcChannels'), !on ? '' :
      (voice.length ? '<div class="sec">Kanały głosowe</div>' : '') +
      voice.map(function (c) {
        return '<button class="ch' + (c.id === curId ? ' cur' : '') + '" data-act="join" data-id="' + esc(c.id) + '">' + IC.speaker + '<span class="nm">' + esc(c.name) + '</span></button>' +
          (c.members || []).map(function (m) {
            return '<div class="chm' + (m.speaking ? ' sp' : '') + '">' + avatar(m.name, m.avatar) + '<span class="nm">' + esc(m.name) + '</span>' + (m.deaf ? IC.deaf : m.mute ? IC.mute : '') + '</div>';
          }).join('');
      }).join('') +
      (text.length ? '<div class="sec">Kanały tekstowe</div>' : '') +
      text.map(function (c) {
        return '<button class="ch' + (c.id === chatId ? ' chat-sel' : '') + '" data-act="chat" data-id="' + esc(c.id) + '"><span class="h">#</span><span class="nm">' + esc(c.name) + '</span></button>';
      }).join(''));

    // scena
    var v = on ? st.voice : null;
    $('stageTitle').textContent = v ? v.name : '';
    if (!on) {
      setHTML($('stageBody'), '<div class="stage-msg">' + (MSG[st.status] || MSG.error) +
        ((st.status === 'needs_login' || (st.status === 'error' && st.configured)) ? LOGIN_BTN : '') +
        (st.error ? '<div class="err">' + esc(st.error) + '</div>' : '') + '</div>');
    } else if (!v) {
      setHTML($('stageBody'), '<div class="stage-msg">Nie jesteś na kanale głosowym.<br>Dotknij kanał po lewej, żeby dołączyć.</div>');
    } else {
      var now = Date.now();
      setHTML($('stageBody'), v.members.map(function (m) {
        var vol = volOverride[m.id] && volOverride[m.id].until > now ? volOverride[m.id].v : (m.volume == null ? 100 : m.volume);
        return '<div class="person' + (m.speaking ? ' sp' : '') + '"><div class="bigav">' + avatar(m.name, m.avatar) +
          (m.deaf ? '<span class="badge">' + IC.deaf + '</span>' : m.mute ? '<span class="badge">' + IC.mute + '</span>' : '') + '</div>' +
          (m.me ? '<div class="pn" style="color:' + nameColor(m.name) + '">' + esc(m.name) + '</div><div class="pvol" style="visibility:hidden"><button>−</button><span>100%</span><button>+</button></div>'
            : '<div class="pn" style="color:' + nameColor(m.name) + '">' + esc(m.name) + '</div><div class="pvol"><button data-act="vol" data-id="' + esc(m.id) + '" data-d="-10">−</button><span>' + Math.round(vol) + '%</span><button data-act="vol" data-id="' + esc(m.id) + '" data-d="10">+</button></div>') +
          '</div>';
      }).join(''));
    }
    $('stageTime').textContent = v && v.joined_at ? dur(Math.floor(Date.now() / 1000 - clockSkew) - v.joined_at) : '';

    // czat
    var c = on ? st.chat : null;
    $('chatName').textContent = c ? c.name : (on ? 'Czat' : '');
    $('chatTopic').textContent = c ? (c.topic || '') : '';
    var list = $('chatList');
    var atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    var chatHtml;
    if (!on) chatHtml = '';
    else if (st.chat_error) chatHtml = '<div class="chat-msg">' + esc(st.chat_error) + (st.chat_error.indexOf('ponownie') >= 0 ? LOGIN_BTN : '') + '</div>';
    else if (!c) chatHtml = '<div class="chat-msg">Wybierz kanał tekstowy po lewej.</div>';
    else if (!c.messages.length) chatHtml = '<div class="chat-msg">Brak wiadomości.</div>';
    else chatHtml = c.messages.map(function (m) {
      return '<div class="msg' + (m.mention ? ' mention' : '') + '">' + avatar(m.author, m.avatar) + '<div style="min-width:0"><div class="who" style="color:' + esc(m.color || nameColor(m.author)) + '">' + esc(m.author) + '<small>' + hhmm(m.time) + '</small></div>' +
        '<div class="txt">' + esc(m.content).replace(/(^|\s)(@[\p{L}\p{N}_.]+)/gu, '$1<b style="color:#c9cdfb">$2</b>') + '</div></div></div>';
    }).join('');
    if (setHTML(list, chatHtml) && (atBottom || !list._init)) { list.scrollTop = list.scrollHeight; list._init = true; }
    $('chatInput').textContent = c ? 'Odpisujesz w aplikacji Discord · #' + c.name : 'Odpisujesz w aplikacji Discord na komputerze';

    // dolny pasek
    setHTML($('dcMe'), on ? avatar(me.name, me.avatar) + '<span>' + esc(me.name) + '</span>' : avatar('Discord', null) + '<span>Discord</span>');
    if (Date.now() > holdSettings) {
      $('bMute').classList.toggle('on', !!(st.settings && st.settings.mute));
      $('bDeaf').classList.toggle('on', !!(st.settings && st.settings.deaf));
    }
    ['bShare', 'bCam', 'bLeave'].forEach(function (id) { $(id).classList.toggle('disabled', !v); });

    // powiadomienie jako baner (np. "Jules dzwoni"), znika po 12 s albo po dotknieciu
    var n = on && st.notifications && st.notifications[0];
    var fresh = n && (st.now - n.time) < 12 && n.time > toastDismissed;
    $('dcToast').hidden = !fresh;
    if (fresh) setHTML($('dcToast'), avatar(n.title, n.icon) + '<span class="tx">' + esc(n.title) + '<small>' + esc(n.body) + '</small></span>');

    // soundboard
    if (!$('dcSounds').hidden) {
      setHTML($('dcSounds'), st.sounds_error ? '<div class="snd-msg">' + esc(st.sounds_error) + '</div>'
        : st.sounds == null ? '<div class="snd-msg">Ładowanie dźwięków…</div>'
        : !st.sounds.length ? '<div class="snd-msg">Brak dostępnych dźwięków</div>'
        : st.sounds.map(function (x) { return '<button class="snd" data-act="sound" data-id="' + esc(x.id) + '" data-g="' + esc(x.guild_id || '') + '">' + esc(x.emoji || '🔊') + ' ' + esc(x.name) + '</button>'; }).join(''));
    }
  }

  /* ---------- dane ---------- */
  function poll() {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 900);
    fetch(HELPER + '/api/discord', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (s) {
        clearTimeout(t); fails = 0; helperOk = true; st = s;
        if (s.now) clockSkew = Math.floor(Date.now() / 1000) - s.now;
        render();
      })
      .catch(function () { clearTimeout(t); if (++fails >= 2 && helperOk) { helperOk = false; render(); } });
  }
  function act(cmd, value) { return post(cmd, value).catch(function (e) { if (st) { st.error = e.message; } }).then(poll); }

  /* ---------- dotyk ---------- */
  var lastTap = 0;
  function onTap(e) {
    var el = e.target.closest('[data-act]');
    if (!el || !$('dc').contains(el)) return;
    if (e.preventDefault) e.preventDefault();
    if (Date.now() - lastTap < 300) return;
    lastTap = Date.now();
    var a = el.getAttribute('data-act'), id = el.getAttribute('data-id');
    if (a === 'login') { setHTML($('stageBody'), '<div class="stage-msg">' + MSG.authorizing + '</div>'); act('login'); }
    else if (a === 'guild') act('guild', { guild_id: id });
    else if (a === 'join') { if (!st.voice || st.voice.id !== id) act('join', { channel_id: id }); }
    else if (a === 'chat') act('chat', { channel_id: id });
    else if (a === 'vol') {
      var m = (st.voice.members || []).filter(function (x) { return x.id === id; })[0];
      var base = volOverride[id] && volOverride[id].until > Date.now() ? volOverride[id].v : (m && m.volume != null ? m.volume : 100);
      var nv = Math.max(0, Math.min(200, base + Number(el.getAttribute('data-d'))));
      volOverride[id] = { v: nv, until: Date.now() + 2500 };
      render();
      act('user_volume', { user_id: id, volume: nv });
    }
    else if (a === 'sound') act('play_sound', { sound_id: id, guild_id: el.getAttribute('data-g') });
  }
  $('dc').addEventListener('pointerup', onTap);
  $('dc').addEventListener('click', onTap);

  function press(btn, fn) {
    var last = 0;
    var h = function (e) { if (e && e.preventDefault) e.preventDefault(); if (Date.now() - last < 400) return; last = Date.now(); fn(); };
    btn.addEventListener('pointerup', h);
    btn.addEventListener('click', h);
  }
  press($('bMute'), function () { holdSettings = Date.now() + 1200; $('bMute').classList.toggle('on'); act('mute'); });
  press($('bDeaf'), function () { holdSettings = Date.now() + 1200; $('bDeaf').classList.toggle('on'); act('deaf'); });
  press($('bShare'), function () { act('screenshare'); });
  press($('bCam'), function () { act('video'); });
  press($('bLeave'), function () { act('leave'); });
  press($('bSound'), function () {
    var box = $('dcSounds');
    box.hidden = !box.hidden;
    $('bSound').classList.toggle('on', !box.hidden);
    if (!box.hidden) { box._h = null; act('sounds'); }
    render();
  });
  press($('dcToast'), function () { toastDismissed = Math.floor(Date.now() / 1000) - clockSkew; $('dcToast').hidden = true; });

  var prevHook = window.edgeOnSettings;
  window.edgeOnSettings = function () { if (typeof prevHook === 'function') prevHook(); applyView(); };

  poll();
  setInterval(poll, 700);
})();
