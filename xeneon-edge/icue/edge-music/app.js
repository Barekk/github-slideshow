/* Edge Music - widget iCUE (Xeneon Edge).
   Dane "teraz odtwarzane" i sterowanie: wtyczka iCUE Media Data Provider
   (window.plugins.Mediadataprovider): songName, artist, album, thumbnail, isPlaying,
   triggerPlayPause(), triggerNextTrack(), triggerPreviousTrack().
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

var edgeBound = false, edgeDemo = null, edgeLastArt = null;
function $(id) { return document.getElementById(id); }
function edgeMedia() { return window.plugins && window.plugins.Mediadataprovider; }

function edgeState() {
  if (edgeDemo) return edgeDemo;
  var m = edgeMedia();
  if (!m) return null;
  return { title: m.songName || '', artist: m.artist || '', album: m.album || '', art: m.thumbnail || '', playing: !!m.isPlaying };
}

function edgeRender() {
  var s = edgeState();
  var app = $('app');
  var idle = !s || (!s.title && !s.playing);
  app.classList.toggle('idle', idle);
  app.classList.toggle('playing', !!(s && s.playing));
  if (idle) {
    $('title').textContent = 'Nic nie gra';
    $('artist').textContent = 'Włącz muzykę w Spotify, Apple Music, TIDAL, Deezer lub w przeglądarce';
    $('album').textContent = '';
  } else {
    $('title').textContent = s.title || 'Bez tytułu';
    $('artist').textContent = s.artist;
    $('album').textContent = s.album;
  }
  edgeSetArt(s && s.art ? s.art : null);
}

function edgeSetArt(url) {
  if (url === edgeLastArt) return;
  edgeLastArt = url;
  if (!url) { document.body.classList.remove('has-art'); return; }
  var pre = new Image();
  pre.onload = function () {
    if (edgeLastArt !== url) return;
    $('artImg').src = url; $('bgImg').src = url;
    document.body.classList.add('has-art');
    edgeExtractColors(pre);
  };
  pre.onerror = function () { document.body.classList.remove('has-art'); };
  pre.src = url;
}

/* Kolory tla dobierane z okladki */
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

function edgeBindMedia() {
  var m = edgeMedia();
  if (!m || edgeBound) return;
  edgeBound = true;
  edgeDemo = null;
  ['songName', 'artist', 'album', 'thumbnail', 'isPlaying'].forEach(function (p) {
    if (m[p + 'Changed'] && m[p + 'Changed'].connect) m[p + 'Changed'].connect(edgeRender);
  });
  edgeRender();
}

/* Przyciski podpinane od razu; wtyczka odczytywana w chwili nacisniecia. */
function edgePress(btn, method) {
  var last = 0;
  var handler = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    var now = Date.now();
    if (now - last < 350) return;
    last = now;
    btn.classList.add('pressed');
    setTimeout(function () { btn.classList.remove('pressed'); }, 150);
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

/* Tryb demo - tylko poza iCUE (np. podglad w przegladarce). */
var EDGE_DEMO_TRACKS = [
  { title: 'Northern Lights', artist: 'Aurora Drive', album: 'Midnight Signals', colors: ['#ff6a88', '#6a3fb5', '#0b1a4a'] },
  { title: 'Golden Hour Drive', artist: 'The Midnight Coast', album: 'Sunset Tapes', colors: ['#f7b733', '#fc4a1a', '#4a0d2b'] },
  { title: 'Deep Blue', artist: 'Low Tide', album: 'Harbour', colors: ['#43cea2', '#185a9d', '#06142e'] }
];
var edgeDemoIdx = 0;
function edgeDemoArt(t) {
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="' + t.colors[0] + '"/><stop offset=".5" stop-color="' + t.colors[1] + '"/><stop offset="1" stop-color="' + t.colors[2] + '"/></linearGradient></defs>' +
    '<rect width="400" height="400" fill="url(#g)"/><circle cx="200" cy="220" r="70" fill="#fff" opacity=".85"/>' +
    '<path d="M0 300 Q100 270 200 300 T400 290 V400 H0z" fill="#000" opacity=".35"/></svg>';
  return 'data:image/svg+xml;base64,' + btoa(svg);
}
function edgeDemoTrack(playing) {
  var t = EDGE_DEMO_TRACKS[edgeDemoIdx % EDGE_DEMO_TRACKS.length];
  edgeDemo = { title: t.title, artist: t.artist, album: t.album, art: edgeDemoArt(t), playing: playing };
}
function edgeDemoCmd(method) {
  if (method === 'triggerPlayPause') edgeDemo.playing = !edgeDemo.playing;
  if (method === 'triggerNextTrack') { edgeDemoIdx++; edgeDemoTrack(true); }
  if (method === 'triggerPreviousTrack') { edgeDemoIdx = (edgeDemoIdx + EDGE_DEMO_TRACKS.length - 1) % EDGE_DEMO_TRACKS.length; edgeDemoTrack(true); }
  edgeRender();
}

function edgeClock() { var n = new Date(); $('clock').textContent = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); }
edgeClock(); setInterval(edgeClock, 5000);

edgeApplyTheme();
if (typeof iCUE_initialized !== 'undefined' && iCUE_initialized) edgeInit();
/* Zapas: gdyby sygnaly nie przyszly, odswiezamy stan co sekunde. */
setInterval(function () { if (!edgeBound) edgeBindMedia(); edgeRender(); }, 1000);
setTimeout(function () {
  if (!edgeMedia() && typeof iCUE_initialized === 'undefined') { edgeDemoTrack(true); edgeRender(); }
}, 1500);
edgeRender();
