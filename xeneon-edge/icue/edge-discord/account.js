/* Edge Discord - widok "Moje konto".
   Dane z pomocnika Edge Helper (music_server.py) na http://127.0.0.1:5577, ktory laczy sie
   z aplikacja Discord na PC przez oficjalne Discord RPC (logowanie oknem "Autoryzuj" w Discordzie).
   Bez pomocnika widget dziala jak dotad (publiczny widget serwera). */

(function () {
  var HELPER = 'http://127.0.0.1:5577';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('edgeDc.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('edgeDc.' + k, JSON.stringify(v)); } catch (e) {} }
  };
  var ICON_MUTE = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a4 4 0 0 0-4 4v1.6l8 8V6a4 4 0 0 0-4-4zM3.7 2.3 2.3 3.7 8 9.4V11a4 4 0 0 0 5.9 3.5l1.5 1.5A6 6 0 0 1 6 11H4a8 8 0 0 0 7 7.9V22h2v-3.1a7.9 7.9 0 0 0 3.8-1.5l3.5 3.5 1.4-1.4L3.7 2.3zM18 11h2a8 8 0 0 1-1 3.9l-1.5-1.5c.3-.8.5-1.6.5-2.4z"/></svg>';
  var ICON_DEAF = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.7 2.3 2.3 3.7l2.1 2.1A9.9 9.9 0 0 0 2 12v6a3 3 0 0 0 3 3h2v-8H4a8 8 0 0 1 1.8-5.8l12.5 12.5A3 3 0 0 1 17 20h-1v1h1a3 3 0 0 0 2.3-1.1l1 1 1.4-1.4L3.7 2.3zM12 2a9.9 9.9 0 0 0-5.3 1.5l1.5 1.5A8 8 0 0 1 20 12v.2l2 2V12A10 10 0 0 0 12 2z"/></svg>';
  var PALETTE = ['#5865f2', '#eb459e', '#3ba55c', '#faa61a', '#ed4245', '#9b59b6', '#1abc9c', '#e67e22'];
  var colorFor = function (s) { var n = 0; String(s).split('').forEach(function (c) { n += c.charCodeAt(0); }); return PALETTE[n % PALETTE.length]; };

  function avatar(name, url, small) {
    var ini = '<div class="ini" style="background:' + colorFor(name) + '">' + esc((name || '?').charAt(0).toUpperCase()) + '</div>';
    var img = url ? '<img src="' + esc(url) + '" alt="" style="position:absolute;inset:0" onerror="this.remove()">' : '';
    return '<div class="av' + (small ? ' sm' : '') + '">' + ini + img + '</div>';
  }

  var helperOk = false, fails = 0, st = null, hold = 0;
  var view = store.get('view', 'acct');

  function guildSet() { return String(typeof edgeProp === 'function' ? edgeProp('guildId', '') : '').replace(/\D/g, '') !== ''; }
  function applyView() {
    var g = guildSet();
    var on = helperOk && (view === 'acct' || !g);
    document.body.classList.toggle('acct-mode', on);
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

  function ago(t) {
    var s = Math.max(0, Math.floor(Date.now() / 1000 - t));
    if (s < 60) return 'teraz';
    if (s < 3600) return Math.floor(s / 60) + ' min';
    return Math.floor(s / 3600) + ' h';
  }

  var lastMe = '';
  function render() {
    applyView();
    if (!st) return;
    var connected = st.status === 'connected';
    // profil (przebudowywany tylko przy zmianie, zeby obrazek nie migal)
    var u = st.user || {};
    var meKey = connected + '|' + u.name + '|' + u.avatar;
    if (meKey !== lastMe) lastMe = meKey, $('meAv').innerHTML = connected
      ? esc((u.name || '?').charAt(0).toUpperCase()) + (u.avatar ? '<img src="' + esc(u.avatar) + '" alt="" style="position:absolute;inset:0" onerror="this.remove()">' : '')
      : '<svg viewBox="0 0 24 24" fill="#fff" width="40" height="40"><path d="M19.6 5.3A17.6 17.6 0 0 0 15.3 4l-.5 1.1a16.3 16.3 0 0 0-5 0L9.3 4a17.5 17.5 0 0 0-4.4 1.3C2.2 9.4 1.4 13.4 1.8 17.3a17.7 17.7 0 0 0 5.4 2.7l1.1-1.8a11.4 11.4 0 0 1-1.8-.9l.4-.3a12.6 12.6 0 0 0 10.8 0l.4.3c-.6.3-1.2.6-1.8.9l1.1 1.8a17.6 17.6 0 0 0 5.4-2.7c.5-4.6-.8-8.5-3.2-12z"/></svg>';
    $('meName').textContent = connected ? (u.name || 'Discord') : 'Discord';
    $('meSub').textContent = connected ? (st.voice ? '🔊 ' + st.voice.name + (st.voice.guild ? ' · ' + st.voice.guild : '') : '@' + (u.username || '')) : 'Moje konto';

    // przyciski / logowanie
    $('vcCtl').hidden = !connected;
    $('loginBox').hidden = connected;
    if (connected) {
      if (Date.now() > hold) {
        $('bMute').classList.toggle('on', !!(st.settings && st.settings.mute));
        $('bDeaf').classList.toggle('on', !!(st.settings && st.settings.deaf));
      }
      $('bLeave').classList.toggle('disabled', !st.voice);
    } else {
      $('loginMsg').innerHTML = MSG[st.status] || MSG.error;
      $('bLogin').hidden = !(st.status === 'needs_login' || (st.status === 'error' && st.configured));
      $('loginErr').hidden = !st.error;
      $('loginErr').textContent = st.error || '';
    }

    // kanal glosowy
    var v = connected ? st.voice : null;
    $('callTitle').textContent = v ? v.name : 'Kanał głosowy';
    $('callSub').textContent = v ? (v.guild || '') : '';
    $('callCount').textContent = v ? v.members.length : '';
    $('callList').innerHTML = v
      ? v.members.map(function (m) {
          return '<div class="cm' + (m.speaking ? ' speaking' : '') + '">' + avatar(m.name, m.avatar, false) +
            '<span class="nm">' + esc(m.name) + '</span><span class="ic">' + (m.mute ? ICON_MUTE : '') + (m.deaf ? ICON_DEAF : '') + '</span></div>';
        }).join('')
      : '<div class="vc-empty" style="grid-column:1/-1">' + (connected ? 'Nie jesteś na kanale głosowym.<br><small>Dołącz do kanału w Discordzie, a pojawi się tutaj.</small>' : 'Zaloguj się, żeby zobaczyć swój kanał głosowy.') + '</div>';

    // powiadomienia
    var n = connected ? (st.notifications || []) : [];
    $('clearNotif').hidden = !n.length;
    $('notifList').innerHTML = n.length
      ? n.map(function (x) {
          return '<div class="nt">' + avatar(x.title, x.icon, false) + '<div class="nt-info"><div class="tt">' + esc(x.title) + '</div><div class="bd">' + esc(x.body) + '</div></div><span class="tm">' + ago(x.time) + '</span></div>';
        }).join('')
      : '<div class="vc-empty">' + (connected ? 'Brak nowych powiadomień' : '') + '</div>';
  }

  function poll() {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 900);
    fetch(HELPER + '/api/discord', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (s) { clearTimeout(t); fails = 0; helperOk = true; st = s; render(); })
      .catch(function () {
        clearTimeout(t);
        if (++fails >= 2 && helperOk) { helperOk = false; render(); }
      });
  }

  function press(btn, fn) {
    var last = 0;
    var h = function (e) {
      if (e && e.preventDefault) e.preventDefault();
      if (Date.now() - last < 400) return;
      last = Date.now();
      fn();
    };
    btn.addEventListener('pointerup', h);
    btn.addEventListener('click', h);
  }
  press($('bMute'), function () { hold = Date.now() + 1200; $('bMute').classList.toggle('on'); post('mute').catch(function () {}).then(poll); });
  press($('bDeaf'), function () { hold = Date.now() + 1200; $('bDeaf').classList.toggle('on'); post('deaf').catch(function () {}).then(poll); });
  press($('bLeave'), function () { post('leave').catch(function () {}).then(poll); });
  press($('bLogin'), function () {
    $('loginMsg').innerHTML = MSG.authorizing;
    post('login').catch(function (e) { $('loginErr').hidden = false; $('loginErr').textContent = e.message; }).then(poll);
  });
  press($('clearNotif'), function () { post('clear_notifications').catch(function () {}).then(poll); });

  // przejscie miedzy widokami po zmianie ustawien (np. wpisaniu ID serwera)
  var prevHook = window.edgeOnSettings;
  window.edgeOnSettings = function () { if (typeof prevHook === 'function') prevHook(); applyView(); };

  poll();
  setInterval(poll, 700);
})();
