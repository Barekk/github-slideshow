/* Edge Music - widget iCUE (Xeneon Edge).

   Zrodla danych (wybierane automatycznie):
   1. Pomocnik Edge Music (music_server.py) na http://127.0.0.1:5577 - pelne dane z Windows:
      pozycja i dlugosc utworu, przewijanie, losowo/powtarzanie, nazwa aplikacji.
   2. Wtyczka iCUE Media Data Provider (window.plugins.Mediadataprovider):
      songName, artist, album, thumbnail, isPlaying + triggerPlayPause/NextTrack/PreviousTrack.
      Jesli kiedys udostepni pozycje/dlugosc, zostana uzyte automatycznie.
   3. Tryb demo - tylko poza iCUE (podglad w przegladarce).

   Uwaga: bez trybu strict - iCUE wstrzykuje ustawienia jako zmienne globalne. */

function edgeProp(name, def) {
  var v = window[name];
  return (v !== undefined && v !== null && v !== '') ? v : def;
}
function edgeApplyTheme() {
  var s = document.documentElement.style;
  s.setProperty('--text', edgeProp('textColor', '#FFFFFF'));
  s.setProperty('--accent', edgeProp('accentColor', '#3DD6C6'));
  s.setProperty('--bg', edgeProp('backgroundColor', '#000000'));
  var t = Number(edgeProp('transparency', 80));
  s.setProperty('--bg-opacity', isFinite(t) ? Math.min(100, Math.max(0, t)) / 100 : 0.8);
}
function edgeInit() { edgeApplyTheme(); edgeBindMedia(); }
icueEvents = { onICUEInitialized: edgeInit, onDataUpdated: edgeApplyTheme };
pluginMediadataproviderEvents = { onInitialized: function () { edgeBindMedia(); } };

var EDGE_HELPER = 'http://127.0.0.1:5577';
var EDGE_APP_COLORS = { 'Spotify': '#1ed760', 'Apple Music': '#fa2d48', 'iTunes': '#fb5bc5', 'TIDAL': '#ffffff', 'Deezer': '#a238ff',
  'YouTube Music': '#ff0033', 'SoundCloud': '#ff5500', 'Amazon Music': '#25d1da' };

var edgeBound = false, edgeDemo = null, edgeLastArt = null;
var edgeHelper = null;          // ostatni stan z pomocnika (gdy dziala)
var edgeHelperFails = 0, edgeHelperNext = 0;
var edgeCur = null, edgeCurAt = 0, edgeDragging = false, edgeDragPos = 0;

function $(id) { return document.getElementById(id); }
function edgeMedia() { return window.plugins && window.plugins.Mediadataprovider; }
function edgePad(n) { return String(n).padStart(2, '0'); }
function edgeFmt(s) {
  s = Math.max(0, Math.floor(s || 0));
  var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? h + ':' + edgePad(m) + ':' + edgePad(s % 60) : m + ':' + edgePad(s % 60);
}

/* Pozycja/dlugosc z wtyczki iCUE - jesli kiedys sie pojawia (sekundy lub milisekundy). */
function edgePluginNumber(m, names) {
  for (var i = 0; i < names.length; i++) {
    var v = m[names[i]];
    if (typeof v === 'function') continue;
    v = Number(v);
    if (isFinite(v) && v > 0) return v;
  }
  return null;
}

/* ---------- Zbieranie stanu ---------- */
function edgeState() {
  if (edgeHelper && edgeHelper.active) {
    var h = edgeHelper;
    return { mode: 'helper', title: h.title, artist: h.artist, album: h.album,
      art: h.art ? (h.art.indexOf('data:') === 0 ? h.art : EDGE_HELPER + h.art) : '',
      playing: !!h.playing, position: h.position, duration: h.duration, seekable: !!h.seekable,
      shuffle: h.shuffle, repeat: h.repeat, can: h.can || {}, source: h.source, volume: h.volume };
  }
  if (edgeDemo) return edgeDemo;
  var m = edgeMedia();
  if (!m) return null;
  var st = { mode: 'plugin', title: m.songName || '', artist: m.artist || '', album: m.album || '', art: m.thumbnail || '', playing: !!m.isPlaying };
  var dur = edgePluginNumber(m, ['duration', 'length', 'totalTime', 'endTime', 'songLength', 'trackLength']);
  var pos = edgePluginNumber(m, ['position', 'currentPosition', 'playbackPosition', 'elapsed', 'elapsedTime', 'progress', 'currentTime']);
  if (dur) {
    var ms = dur > 36000;
    st.duration = ms ? dur / 1000 : dur;
    st.position = pos ? (ms || pos > 36000 ? pos / 1000 : pos) : 0;
    st.seekable = false;
  }
  return st;
}

function edgeRender() {
  var s = edgeState();
  var body = document.body, app = $('app');
  var idle = !s || (!s.title && !s.playing);
  app.classList.toggle('idle', idle);
  app.classList.toggle('playing', !!(s && s.playing));
  if (idle) {
    $('title').textContent = 'Nic nie gra';
    $('artist').textContent = 'Włącz muzykę w Spotify, Apple Music, TIDAL, Deezer lub w przeglądarce';
    $('album').textContent = '';
  } else {
    $('title').textContent = s.title || 'Bez tytułu';
    $('artist').textContent = s.artist || '';
    $('album').textContent = s.album || '';
  }
  edgeSetArt(s && s.art ? s.art : null);

  // Pozycja i dlugosc
  var hasProg = !!(s && !idle && s.duration > 0);
  body.classList.toggle('has-progress', hasProg);
  if (hasProg) {
    edgeCur = { position: s.position || 0, duration: s.duration, playing: s.playing, seekable: !!s.seekable };
    edgeCurAt = performance.now();
  } else edgeCur = null;
  $('bar').classList.toggle('off', !(hasProg && s.seekable));

  // Zrodlo (aplikacja)
  var src = s && s.mode === 'helper' && !idle ? s.source : '';
  body.classList.toggle('has-src', !!src);
  $('src').textContent = src || '';
  $('src').style.setProperty('--srcc', EDGE_APP_COLORS[src] || '#ffffff');

  edgeRenderVolume(s);

  // Losowo / powtarzanie
  var opts = !!(s && (s.mode === 'helper' || s.mode === 'demo') && !idle);
  body.classList.toggle('has-opts', opts);
  if (opts) {
    var can = s.can || {};
    var sh = $('shuffle'), rp = $('repeat');
    sh.classList.toggle('disabled', !can.shuffle || s.shuffle == null);
    sh.classList.toggle('on', !!s.shuffle);
    rp.classList.toggle('disabled', !can.repeat || s.repeat == null);
    rp.classList.toggle('on', s.repeat === 'list' || s.repeat === 'track');
    rp.classList.toggle('rep-track', s.repeat === 'track');
  }
}

function edgeCurPos() {
  if (!edgeCur) return 0;
  var p = edgeCur.position + (edgeCur.playing ? (performance.now() - edgeCurAt) / 1000 : 0);
  if (edgeDemo && p >= edgeCur.duration) { edgeDemo.position = 0; edgeCur.position = 0; edgeCurAt = performance.now(); p = 0; }
  return Math.min(Math.max(p, 0), edgeCur.duration);
}
function edgeDrawProgress(pos) {
  if (!edgeCur) return;
  var pct = edgeCur.duration ? pos / edgeCur.duration * 100 : 0;
  $('fill').style.width = pct + '%';
  $('knob').style.left = pct + '%';
  $('tPos').textContent = edgeFmt(pos);
  $('tDur').textContent = edgeFmt(edgeCur.duration);
}
function edgeFrame() {
  if (edgeCur && !edgeDragging) edgeDrawProgress(edgeCurPos());
  requestAnimationFrame(edgeFrame);
}
requestAnimationFrame(edgeFrame);

/* ---------- Okladka i kolory ---------- */
function edgeSetArt(url) {
  if (url === edgeLastArt) return;
  edgeLastArt = url;
  if (!url) { document.body.classList.remove('has-art'); return; }
  var pre = new Image();
  pre.crossOrigin = 'anonymous';
  pre.onload = function () {
    if (edgeLastArt !== url) return;
    $('artImg').src = url; $('bgImg').src = url;
    document.body.classList.add('has-art');
    edgeExtractColors(pre);
  };
  pre.onerror = function () { document.body.classList.remove('has-art'); };
  pre.src = url;
}

function edgeExtractColors(img) {
  try {
    var c = document.createElement('canvas'); c.width = c.height = 24;
    var x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 24, 24);
    var d = x.getImageData(0, 0, 24, 24).data, buckets = {};
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      var max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max ? (max - min) / max : 0, lum = max / 255;
      if (lum < .12 || lum > .97) continue;
      var k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5), w = .3 + sat * 2;
      var o = buckets[k] || (buckets[k] = { r: 0, g: 0, b: 0, w: 0 });
      o.r += r * w; o.g += g * w; o.b += b * w; o.w += w;
    }
    var list = Object.keys(buckets).map(function (k) { return buckets[k]; }).sort(function (a, b) { return b.w - a.w; });
    if (!list.length) return;
    var col = function (o) { return 'rgb(' + Math.round(o.r / o.w) + ',' + Math.round(o.g / o.w) + ',' + Math.round(o.b / o.w) + ')'; };
    var p = list[0];
    var dist = function (o) { return Math.abs(o.r / o.w - p.r / p.w) + Math.abs(o.g / o.w - p.g / p.w) + Math.abs(o.b / o.w - p.b / p.w); };
    var q = list.filter(function (o) { return o !== p && dist(o) > 90; })[0] || list[1] || p;
    var root = document.documentElement.style;
    root.setProperty('--c1', col(q)); root.setProperty('--c2', col(p));
  } catch (e) { /* zostaja domyslne kolory */ }
}

/* ---------- Wtyczka iCUE ---------- */
function edgeBindMedia() {
  var m = edgeMedia();
  if (!m || edgeBound) return;
  edgeBound = true;
  edgeDemo = null;
  ['songName', 'artist', 'album', 'thumbnail', 'isPlaying'].forEach(function (p) {
    if (m[p + 'Changed'] && m[p + 'Changed'].connect) m[p + 'Changed'].connect(function () { if (!edgeHelper || !edgeHelper.active) edgeRender(); });
  });
  edgeRender();
}

/* ---------- Pomocnik Edge Music (opcjonalny) ---------- */
function edgePollHelper() {
  var now = Date.now();
  if (now < edgeHelperNext) return;
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 900);
  fetch(EDGE_HELPER + '/api/state', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { return r.json(); })
    .then(function (s) {
      clearTimeout(timer);
      edgeHelperFails = 0; edgeHelperNext = 0;
      edgeHelper = s;
      if (s.active) edgeDemo = null;
      edgeRender();
    })
    .catch(function () {
      clearTimeout(timer);
      edgeHelperFails++;
      if (edgeHelper) { edgeHelper = null; edgeRender(); }
      // gdy pomocnik nie dziala, sprawdzamy rzadziej (co 5 s)
      edgeHelperNext = Date.now() + (edgeHelperFails > 2 ? 5000 : 1000);
    });
}

function edgeHelperCmd(cmd, value) {
  return fetch(EDGE_HELPER + '/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: cmd, value: value }) })
    .catch(function () {})
    .then(function () { edgeHelperNext = 0; setTimeout(edgePollHelper, 150); setTimeout(edgePollHelper, 700); });
}

/* ---------- Przyciski ---------- */
var EDGE_HELPER_CMDS = { triggerPlayPause: 'toggle', triggerNextTrack: 'next', triggerPreviousTrack: 'prev', shuffle: 'shuffle', repeat: 'repeat' };
function edgePress(btn, method) {
  var last = 0;
  var handler = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    var now = Date.now();
    if (now - last < 350) return;
    last = now;
    btn.classList.add('pressed');
    setTimeout(function () { btn.classList.remove('pressed'); }, 150);
    if (method === 'triggerPlayPause' && edgeCur) { edgeCur.position = edgeCurPos(); edgeCurAt = performance.now(); edgeCur.playing = !edgeCur.playing; }
    if (edgeHelper && edgeHelper.active) return edgeHelperCmd(EDGE_HELPER_CMDS[method]);
    if (edgeDemo) return edgeDemoCmd(method);
    edgeBindMedia();
    var m = edgeMedia();
    try { if (m && typeof m[method] === 'function') m[method](); } catch (err) { $('album').textContent = 'Błąd sterowania: ' + err.message; }
    setTimeout(edgeRender, 300);
  };
  btn.addEventListener('pointerup', handler);
  btn.addEventListener('touchend', handler);
  btn.addEventListener('click', handler);
}
edgePress($('prev'), 'triggerPreviousTrack');
edgePress($('play'), 'triggerPlayPause');
edgePress($('next'), 'triggerNextTrack');
edgePress($('shuffle'), 'shuffle');
edgePress($('repeat'), 'repeat');

/* ---------- Przewijanie (przeciagniecie po pasku) ---------- */
(function () {
  var bar = $('bar');
  function posFrom(e) {
    var r = bar.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (edgeCur ? edgeCur.duration : 0);
  }
  bar.addEventListener('pointerdown', function (e) {
    if (!edgeCur || !edgeCur.seekable) return;
    edgeDragging = true; bar.classList.add('drag');
    try { bar.setPointerCapture(e.pointerId); } catch (err) {}
    edgeDragPos = posFrom(e); edgeDrawProgress(edgeDragPos);
  });
  bar.addEventListener('pointermove', function (e) {
    if (!edgeDragging) return;
    edgeDragPos = posFrom(e); edgeDrawProgress(edgeDragPos);
  });
  function end() {
    if (!edgeDragging) return;
    edgeDragging = false; bar.classList.remove('drag');
    edgeCur.position = edgeDragPos; edgeCurAt = performance.now();
    if (edgeHelper && edgeHelper.active) edgeHelperCmd('seek', edgeDragPos);
    else if (edgeDemo) { edgeDemo.position = edgeDragPos; }
  }
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
})();

/* ---------- Glosnosc aplikacji, ktora gra ---------- */
var edgeVol = null, edgeVolHold = 0, edgeVolSent = 0, edgeVolTimer = null;
function edgeVolFrom(src) {
  // tylko z pomocnikiem; glosnosc aplikacji, ktora gra, a systemowa jako zapas
  var v = src ? src.volume : null;
  if (!v) return null;
  if (v.app) return { target: 'app', name: v.app.name, level: v.app.level, muted: v.app.muted };
  if (v.system) return { target: 'system', name: 'System', level: v.system.level, muted: v.system.muted };
  return null;
}
function edgeRenderVolume(s) {
  var v = edgeVolFrom(s && s.volume ? s : edgeHelper);
  document.body.classList.toggle('has-vol', !!v);
  if (!v) { edgeVol = null; return; }
  if (Date.now() < edgeVolHold && edgeVol && edgeVol.target === v.target) return; // trwa przesuwanie
  edgeVol = v;
  edgeDrawVolume();
}
function edgeDrawVolume() {
  if (!edgeVol) return;
  var el = $('vol');
  el.style.setProperty('--lvl', edgeVol.level + '%');
  el.classList.toggle('muted', !!edgeVol.muted);
  $('volPct').textContent = Math.round(edgeVol.level);
  $('volLabel').textContent = edgeVol.name || '';
}
function edgeVolSend(final) {
  if (!edgeVol) return;
  var now = Date.now();
  clearTimeout(edgeVolTimer);
  if (!final && now - edgeVolSent < 80) { edgeVolTimer = setTimeout(function () { edgeVolSend(true); }, 80); return; }
  edgeVolSent = now;
  var payload = { target: edgeVol.target, level: Math.round(edgeVol.level) };
  if (edgeDemo) { edgeDemo.volume[edgeVol.target === 'app' ? 'app' : 'system'].level = payload.level; return; }
  fetch(EDGE_HELPER + '/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: 'volume', value: payload }) }).catch(function () {});
}
(function () {
  var track = $('vtrack'), dragging = false;
  function levelFrom(e) {
    var r = track.getBoundingClientRect();
    var p = r.width > r.height ? (e.clientX - r.left) / r.width : (r.bottom - e.clientY) / r.height;
    return Math.round(Math.min(1, Math.max(0, p)) * 100);
  }
  function set(e, final) {
    if (!edgeVol) return;
    edgeVol.level = levelFrom(e);
    if (edgeVol.level > 0) edgeVol.muted = false;
    edgeVolHold = Date.now() + 1500;
    edgeDrawVolume();
    edgeVolSend(final);
  }
  track.addEventListener('pointerdown', function (e) {
    if (!edgeVol) return;
    dragging = true; track.classList.add('drag');
    try { track.setPointerCapture(e.pointerId); } catch (err) {}
    set(e, false);
  });
  track.addEventListener('pointermove', function (e) { if (dragging) set(e, false); });
  function end(e) { if (!dragging) return; dragging = false; track.classList.remove('drag'); set(e, true); }
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', function () { dragging = false; track.classList.remove('drag'); });

  var last = 0;
  function mute(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!edgeVol || Date.now() - last < 350) return;
    last = Date.now();
    edgeVol.muted = !edgeVol.muted;
    edgeVolHold = Date.now() + 1500;
    edgeDrawVolume();
    if (edgeDemo) { edgeDemo.volume[edgeVol.target === 'app' ? 'app' : 'system'].muted = edgeVol.muted; return; }
    fetch(EDGE_HELPER + '/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: 'mute', value: { target: edgeVol.target } }) }).catch(function () {});
  }
  $('volMute').addEventListener('pointerup', mute);
  $('volMute').addEventListener('click', mute);
})();

/* ---------- Tryb demo (tylko poza iCUE) ---------- */
var EDGE_DEMO_TRACKS = [
  { title: 'Northern Lights', artist: 'Aurora Drive', album: 'Midnight Signals', len: 204, colors: ['#ff6a88', '#6a3fb5', '#0b1a4a'] },
  { title: 'Golden Hour Drive', artist: 'The Midnight Coast', album: 'Sunset Tapes', len: 233, colors: ['#f7b733', '#fc4a1a', '#4a0d2b'] },
  { title: 'Deep Blue', artist: 'Low Tide', album: 'Harbour', len: 187, colors: ['#43cea2', '#185a9d', '#06142e'] }
];
var edgeDemoIdx = 0;
function edgeDemoArt(t) {
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="' + t.colors[0] + '"/><stop offset=".5" stop-color="' + t.colors[1] + '"/><stop offset="1" stop-color="' + t.colors[2] + '"/></linearGradient></defs>' +
    '<rect width="400" height="400" fill="url(#g)"/><circle cx="200" cy="220" r="70" fill="#fff" opacity=".85"/>' +
    '<path d="M0 300 Q100 270 200 300 T400 290 V400 H0z" fill="#000" opacity=".35"/></svg>';
  return 'data:image/svg+xml;base64,' + btoa(svg);
}
function edgeDemoTrack(playing, pos) {
  var t = EDGE_DEMO_TRACKS[edgeDemoIdx % EDGE_DEMO_TRACKS.length];
  edgeDemo = { mode: 'demo', title: t.title, artist: t.artist, album: t.album, art: edgeDemoArt(t), playing: playing,
    position: pos || 0, duration: t.len, seekable: true, shuffle: false, repeat: 'none', can: { shuffle: true, repeat: true },
    volume: edgeDemo && edgeDemo.volume ? edgeDemo.volume : { system: { level: 64, muted: false }, app: { name: 'Demo', level: 72, muted: false } } };
}
function edgeDemoCmd(method) {
  edgeDemo.position = edgeCurPos();
  if (method === 'triggerPlayPause') edgeDemo.playing = !edgeDemo.playing;
  if (method === 'triggerNextTrack') { edgeDemoIdx++; edgeDemoTrack(true); }
  if (method === 'triggerPreviousTrack') { edgeDemoIdx = (edgeDemoIdx + EDGE_DEMO_TRACKS.length - 1) % EDGE_DEMO_TRACKS.length; edgeDemoTrack(true); }
  if (method === 'shuffle') edgeDemo.shuffle = !edgeDemo.shuffle;
  if (method === 'repeat') edgeDemo.repeat = { none: 'list', list: 'track', track: 'none' }[edgeDemo.repeat];
  edgeRender();
}

/* ---------- Start ---------- */
function edgeClock() { var n = new Date(); $('clock').textContent = edgePad(n.getHours()) + ':' + edgePad(n.getMinutes()); }
edgeClock(); setInterval(edgeClock, 5000);

edgeApplyTheme();
if (typeof iCUE_initialized !== 'undefined' && iCUE_initialized) edgeInit();
edgePollHelper();
setInterval(function () {
  edgePollHelper();
  if (!edgeBound) edgeBindMedia();
  if (edgeDemo && edgeCur) edgeDemo.position = edgeCurPos();
  if (!edgeHelper || !edgeHelper.active) edgeRender();
}, 1000);
setTimeout(function () {
  if (!edgeMedia() && !edgeHelper && typeof iCUE_initialized === 'undefined') { edgeDemoTrack(true, 78); edgeRender(); }
}, 1500);
edgeRender();
