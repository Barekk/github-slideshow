/* Wspolne: ustawienia z iCUE (x-icue-property trafiaja do zmiennych globalnych). */
function edgeProp(name, def) {
  var v = window[name];
  return (v !== undefined && v !== null && v !== '') ? v : def;
}
function edgeApplyTheme() {
  var s = document.documentElement.style;
  s.setProperty('--text', edgeProp('textColor', '#FFFFFF'));
  s.setProperty('--accent', edgeProp('accentColor', '#F5C518'));
  s.setProperty('--bg', edgeProp('backgroundColor', '#000000'));
  var t = Number(edgeProp('transparency', 80));
  s.setProperty('--bg-opacity', isFinite(t) ? Math.min(100, Math.max(0, t)) / 100 : 0.8);
  if (typeof window.edgeOnSettings === 'function') window.edgeOnSettings();
}
icueEvents = { onICUEInitialized: edgeApplyTheme, onDataUpdated: edgeApplyTheme };

(() => {
  const $ = (id) => document.getElementById(id);
  const LOCALE = 'pl-PL';
  const store = {
    get(k, d) { try { const v = localStorage.getItem('edge.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('edge.' + k, JSON.stringify(v)); } catch {} }
  };
  const pad = (n) => String(n).padStart(2, '0');

  /* ---------- ZEGAR ---------- */
  const fmtDate = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
  function isoWeek(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - y0) / 864e5 + 1) / 7);
  }
  let lastDay = -1;
  function tickClock() {
    const n = new Date();
    $('hm').textContent = pad(n.getHours()) + ':' + pad(n.getMinutes());
    $('ss').textContent = pad(n.getSeconds());
    const secs = n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds();
    $('dayBar').style.width = (secs / 864) + '%';
    if (n.getDate() !== lastDay) {
      lastDay = n.getDate();
      const d = fmtDate.format(n);
      $('date').textContent = d.charAt(0).toUpperCase() + d.slice(1);
      const start = new Date(n.getFullYear(), 0, 1);
      const doy = Math.floor((n - start) / 864e5) + 1;
      $('dateSub').textContent = `${n.getFullYear()} · tydzień ${isoWeek(n)} · dzień ${doy}`;
      calOffset = 0; renderCal();
    }
  }

  /* ---------- KALENDARZ ---------- */
  let calOffset = 0;
  const fmtMonth = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
  const dowNames = [...Array(7)].map((_, i) =>
    new Intl.DateTimeFormat(LOCALE, { weekday: 'short' }).format(new Date(2024, 0, 1 + i)).slice(0, 2));
  function renderCal() {
    const now = new Date();
    const base = new Date(now.getFullYear(), now.getMonth() + calOffset, 1);
    $('calTitle').textContent = fmtMonth.format(base);
    const startIdx = (base.getDay() + 6) % 7; // poniedziałek = 0
    const first = new Date(base); first.setDate(1 - startIdx);
    let html = dowNames.map(d => `<div class="dow">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(first); d.setDate(first.getDate() + i);
      const cls = [];
      if (d.getMonth() !== base.getMonth()) cls.push('other');
      else if (i % 7 >= 5) cls.push('we');
      if (d.toDateString() === now.toDateString()) cls.push('today');
      html += `<div class="${cls.join(' ')}">${d.getDate()}</div>`;
    }
    $('calGrid').innerHTML = html;
  }
  $('calPrev').onclick = () => { calOffset--; renderCal(); };
  $('calNext').onclick = () => { calOffset++; renderCal(); };

  /* ---------- POGODA (Open-Meteo, bez klucza API) ---------- */
  const WMO = {
    0: ['☀️', 'Bezchmurnie', '🌙'], 1: ['🌤️', 'Przeważnie słonecznie', '🌙'], 2: ['⛅', 'Częściowe zachmurzenie', '☁️'],
    3: ['☁️', 'Pochmurno'], 45: ['🌫️', 'Mgła'], 48: ['🌫️', 'Szadź'],
    51: ['🌦️', 'Lekka mżawka'], 53: ['🌦️', 'Mżawka'], 55: ['🌧️', 'Gęsta mżawka'],
    56: ['🌧️', 'Marznąca mżawka'], 57: ['🌧️', 'Marznąca mżawka'],
    61: ['🌦️', 'Słaby deszcz'], 63: ['🌧️', 'Deszcz'], 65: ['🌧️', 'Ulewa'],
    66: ['🌧️', 'Marznący deszcz'], 67: ['🌧️', 'Marznący deszcz'],
    71: ['🌨️', 'Słaby śnieg'], 73: ['🌨️', 'Śnieg'], 75: ['❄️', 'Intensywny śnieg'], 77: ['🌨️', 'Ziarna śniegu'],
    80: ['🌦️', 'Przelotny deszcz'], 81: ['🌧️', 'Przelotne opady'], 82: ['⛈️', 'Gwałtowne opady'],
    85: ['🌨️', 'Przelotny śnieg'], 86: ['❄️', 'Śnieżyca'],
    95: ['⛈️', 'Burza'], 96: ['⛈️', 'Burza z gradem'], 99: ['⛈️', 'Burza z gradem']
  };
  const wIcon = (c, day = 1) => { const w = WMO[c] || ['❔']; return (!day && w[2]) ? w[2] : w[0]; };
  const wDesc = (c) => (WMO[c] || [, 'Nieznane'])[1];

  async function resolveLocation() {
    const city = String(edgeProp('city', 'Warszawa')).trim() || 'Warszawa';
    const ll = city.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/);
    if (ll) return { lat: +ll[1], lon: +ll[2], name: `${(+ll[1]).toFixed(2)}, ${(+ll[2]).toFixed(2)}` };
    const cached = store.get('geo', null);
    if (cached && cached.q === city) return cached;
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=pl&format=json`);
    const j = await r.json();
    if (!j.results || !j.results.length) throw new Error(`Nie znaleziono miasta „${city}”`);
    const g = { q: city, lat: j.results[0].latitude, lon: j.results[0].longitude, name: j.results[0].name };
    store.set('geo', g);
    return g;
  }

  async function loadWeather() {
    try {
      const loc = await resolveLocation();
      $('wCity').textContent = loc.name;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
        `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day` +
        `&hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max` +
        `&timezone=auto&forecast_days=6`;
      const j = await (await fetch(url)).json();
      store.set('wcache', { j, name: loc.name, t: Date.now() });
      renderWeather(j);
    } catch (e) {
      const c = store.get('wcache', null);
      if (c) { $('wCity').textContent = c.name; renderWeather(c.j, true); }
      else $('wBody').innerHTML = `<div class="w-msg">Brak danych pogodowych<br><small>${e.message || e}</small></div>`;
    }
  }

  function renderWeather(j, stale) {
    const c = j.current, dly = j.daily, hr = j.hourly;
    const hm = (s) => s.slice(11, 16);
    const nowIdx = Math.max(0, hr.time.findIndex(t => t >= c.time.slice(0, 13)));
    let hours = '';
    for (let k = 1; k <= 7; k++) {
      const i = nowIdx + k * 2; if (i >= hr.time.length) break;
      hours += `<div><div class="h">${hm(hr.time[i])}</div><div class="i">${wIcon(hr.weather_code[i], hr.is_day[i])}</div><div class="t">${Math.round(hr.temperature_2m[i])}°</div></div>`;
    }
    const fmtDow = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' });
    let days = '';
    for (let i = 1; i < dly.time.length; i++) {
      days += `<div><div class="d">${fmtDow.format(new Date(dly.time[i] + 'T12:00'))}</div><div class="i">${wIcon(dly.weather_code[i])}</div>` +
        `<div class="t">${Math.round(dly.temperature_2m_max[i])}° <span>${Math.round(dly.temperature_2m_min[i])}°</span></div></div>`;
    }
    $('wBody').innerHTML = `
      <div class="w-now">
        <div class="w-icon">${wIcon(c.weather_code, c.is_day)}</div>
        <div class="w-temp">${Math.round(c.temperature_2m)}°</div>
        <div>
          <div class="w-desc">${wDesc(c.weather_code)}</div>
          <div class="w-meta">Odczuwalna ${Math.round(c.apparent_temperature)}° · ${Math.round(dly.temperature_2m_max[0])}°/${Math.round(dly.temperature_2m_min[0])}°<br>
          💧 ${c.relative_humidity_2m}% · 💨 ${Math.round(c.wind_speed_10m)} km/h<br>
          ☔ ${dly.precipitation_probability_max[0] ?? 0}%<br>🌅 ${hm(dly.sunrise[0])} · 🌇 ${hm(dly.sunset[0])}</div>
        </div>
      </div>
      <div class="w-hours">${hours}</div>
      <div class="w-days">${days}</div>`;
    const t = new Date();
    $('wUpd').textContent = (stale ? '⚠ ' : '') + pad(t.getHours()) + ':' + pad(t.getMinutes());
  }

  /* ---------- MINUTNIK ---------- */
  const ring = $('ring'), C = 2 * Math.PI * 52;
  ring.style.strokeDasharray = C;
  let total = store.get('tmin', 25) * 60, endAt = null, remaining = total, timerId = null;
  function fmtT(s) { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s % 60); }
  function drawTimer() {
    $('tText').textContent = fmtT(remaining);
    ring.style.strokeDashoffset = C * (1 - remaining / total);
  }
  function beep() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [0, .35, .7].forEach(off => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(.0001, ac.currentTime + off);
        g.gain.exponentialRampToValueAtTime(.3, ac.currentTime + off + .02);
        g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + off + .3);
        o.start(ac.currentTime + off); o.stop(ac.currentTime + off + .32);
      });
    } catch {}
  }
  function stepTimer() {
    remaining = (endAt - Date.now()) / 1000;
    if (remaining <= 0) {
      remaining = 0; clearInterval(timerId); timerId = null; endAt = null;
      $('timer').classList.add('done'); $('tStart').textContent = 'Start'; beep();
    }
    drawTimer();
  }
  $('tStart').onclick = () => {
    $('timer').classList.remove('done');
    if (timerId) { clearInterval(timerId); timerId = null; endAt = null; $('tStart').textContent = 'Start'; return; }
    if (remaining <= 0) remaining = total;
    endAt = Date.now() + remaining * 1000;
    timerId = setInterval(stepTimer, 250); $('tStart').textContent = 'Pauza';
  };
  $('tReset').onclick = () => {
    clearInterval(timerId); timerId = null; endAt = null; remaining = total;
    $('timer').classList.remove('done'); $('tStart').textContent = 'Start'; drawTimer();
  };
  $('presets').querySelectorAll('[data-min]').forEach(b => {
    b.classList.toggle('active', +b.dataset.min * 60 === total);
    b.onclick = () => {
      $('presets').querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
      total = +b.dataset.min * 60; store.set('tmin', +b.dataset.min);
      $('tReset').onclick();
    };
  });

  /* ---------- ZADANIA ---------- */
  let todos = store.get('todos', [
    { t: 'Dotknij zadania, aby je odhaczyć', d: false },
    { t: 'Usuń przyciskiem ×', d: false }
  ]);
  const esc = (s) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function renderTodos() {
    $('todoList').innerHTML = todos.length
      ? todos.map((x, i) => `<li class="${x.d ? 'done' : ''}" data-i="${i}"><span class="box">${x.d ? '✓' : ''}</span><span class="txt">${esc(x.t)}</span><button class="del" data-del="${i}" aria-label="Usuń">×</button></li>`).join('')
      : '<div class="empty">Brak zadań 🎉</div>';
    const open = todos.filter(x => !x.d).length;
    $('todoCount').textContent = todos.length ? `${open}/${todos.length}` : '';
    store.set('todos', todos);
  }
  $('todoList').onclick = (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { todos.splice(+del.dataset.del, 1); return renderTodos(); }
    const li = e.target.closest('li');
    if (li) { const x = todos[+li.dataset.i]; x.d = !x.d; renderTodos(); }
  };
  $('todoForm').onsubmit = (e) => {
    e.preventDefault();
    const v = $('todoInput').value.trim();
    if (v) { todos.unshift({ t: v, d: false }); $('todoInput').value = ''; renderTodos(); }
    $('todoInput').blur();
  };

  /* ---------- USTAWIENIA iCUE ---------- */
  let lastCity = null;
  window.edgeOnSettings = () => {
    const c = String(edgeProp('city', 'Warszawa'));
    if (lastCity !== null && c !== lastCity) loadWeather();
    lastCity = c;
  };

  /* ---------- START ---------- */
  tickClock(); setInterval(tickClock, 1000);
  drawTimer(); renderTodos();
  edgeApplyTheme();
  loadWeather(); setInterval(loadWeather, 15 * 60 * 1000);
})();
