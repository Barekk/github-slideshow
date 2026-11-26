/* Wspolne: ustawienia z iCUE (x-icue-property trafiaja do zmiennych globalnych). */
function edgeProp(name, def) {
  var v = window[name];
  return (v !== undefined && v !== null && v !== '') ? v : def;
}
function edgeApplyTheme() {
  var s = document.documentElement.style;
  s.setProperty('--text', edgeProp('textColor', '#FFFFFF'));
  s.setProperty('--accent', edgeProp('accentColor', '#5865F2'));
  s.setProperty('--bg', edgeProp('backgroundColor', '#000000'));
  var t = Number(edgeProp('transparency', 80));
  s.setProperty('--bg-opacity', isFinite(t) ? Math.min(100, Math.max(0, t)) / 100 : 0.8);
  if (typeof window.edgeOnSettings === 'function') window.edgeOnSettings();
}
icueEvents = { onICUEInitialized: edgeApplyTheme, onDataUpdated: edgeApplyTheme };

(() => {
  const $ = (id) => document.getElementById(id);
  const guildId = () => String(edgeProp('guildId', '')).replace(/\D/g, '');
  const REFRESH = 60 * 1000;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('edgeDc.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('edgeDc.' + k, JSON.stringify(v)); } catch {} }
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');

  const ICON = {
    logo: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M19.6 5.3A17.6 17.6 0 0 0 15.3 4l-.5 1.1a16.3 16.3 0 0 0-5 0L9.3 4a17.5 17.5 0 0 0-4.4 1.3C2.2 9.4 1.4 13.4 1.8 17.3a17.7 17.7 0 0 0 5.4 2.7l1.1-1.8a11.4 11.4 0 0 1-1.8-.9l.4-.3a12.6 12.6 0 0 0 10.8 0l.4.3c-.6.3-1.2.6-1.8.9l1.1 1.8a17.6 17.6 0 0 0 5.4-2.7c.5-4.6-.8-8.5-3.2-12zM8.5 14.9c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1zm7 0c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1z"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.4 3.2A1 1 0 0 1 13 4v16a1 1 0 0 1-1.6.8L6.7 17H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.7l4.7-3.8zM15.5 8.5a5 5 0 0 1 0 7l-1.4-1.4a3 3 0 0 0 0-4.2l1.4-1.4zm2.8-2.8a9 9 0 0 1 0 12.6l-1.4-1.4a7 7 0 0 0 0-9.8l1.4-1.4z"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a4 4 0 0 0-4 4v1.6l8 8V6a4 4 0 0 0-4-4zM3.7 2.3 2.3 3.7 8 9.4V11a4 4 0 0 0 5.9 3.5l1.5 1.5A6 6 0 0 1 6 11H4a8 8 0 0 0 7 7.9V22h2v-3.1a7.9 7.9 0 0 0 3.8-1.5l3.5 3.5 1.4-1.4L3.7 2.3zM18 11h2a8 8 0 0 1-1 3.9l-1.5-1.5c.3-.8.5-1.6.5-2.4z"/></svg>',
    deaf: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.7 2.3 2.3 3.7l2.1 2.1A9.9 9.9 0 0 0 2 12v6a3 3 0 0 0 3 3h2v-8H4a8 8 0 0 1 1.8-5.8l12.5 12.5A3 3 0 0 1 17 20h-1v1h1a3 3 0 0 0 2.3-1.1l1 1 1.4-1.4L3.7 2.3zM12 2a9.9 9.9 0 0 0-5.3 1.5l1.5 1.5A8 8 0 0 1 20 12v.2l2 2V12A10 10 0 0 0 12 2z"/></svg>'
  };
  const STATUS_COLOR = { online: 'var(--online)', idle: 'var(--idle)', dnd: 'var(--dnd)', offline: 'var(--offline)' };
  const PALETTE = ['#5865f2', '#eb459e', '#3ba55c', '#faa61a', '#ed4245', '#9b59b6', '#1abc9c', '#e67e22'];
  const colorFor = (s) => PALETTE[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];

  function avatar(m, small) {
    const st = `<i class="st" style="background:${STATUS_COLOR[m.status] || STATUS_COLOR.online}"></i>`;
    const ini = `<div class="ini" style="background:${colorFor(m.username)}">${esc((m.username || '?').charAt(0).toUpperCase())}</div>`;
    const img = m.avatar_url ? `<img src="${esc(m.avatar_url)}" alt="" loading="lazy" onerror="this.outerHTML=this.dataset.f" data-f='${ini.replace(/'/g, '&#39;')}'>` : ini;
    return `<div class="av${small ? ' sm' : ''}${m.speaking ? ' speaking' : ''}">${img}${st}</div>`;
  }

  /* ---------- DANE DEMO (gdy brak ?guild=) ---------- */
  function demoData() {
    const ch = [{ id: 'c1', name: 'Lobby', position: 0 }, { id: 'c2', name: 'Gaming 🎮', position: 1 }, { id: 'c3', name: 'Muzyka 🎵', position: 2 }, { id: 'c4', name: 'AFK', position: 3 }];
    const raw = [
      ['Kuba', 'online', 'Counter-Strike 2', 'c2', { speaking: true }], ['Ola', 'online', 'Counter-Strike 2', 'c2', { self_mute: true }],
      ['Marek', 'dnd', 'Counter-Strike 2', 'c2'], ['Zosia', 'online', null, 'c1'], ['Tomek', 'idle', 'Spotify', 'c3', { self_deaf: true }],
      ['Bartek', 'online', 'Baldur\'s Gate 3'], ['Ania', 'online', null], ['Piotr', 'idle', null], ['Kasia', 'dnd', 'Valorant'],
      ['Michał', 'online', 'Minecraft'], ['Natalia', 'online', null], ['Wojtek', 'idle', 'Rocket League'], ['Ewa', 'online', null]
    ];
    const members = raw.map(([u, s, g, c, x], i) => ({ id: 'm' + i, username: u, status: s, avatar_url: null, game: g ? { name: g } : undefined, channel_id: c, ...(x || {}) }));
    return { name: 'Tryb demo', instant_invite: null, channels: ch, members, presence_count: 42, demo: true };
  }

  /* ---------- POBIERANIE ---------- */
  async function load() {
    const GUILD = guildId();
    if (!GUILD) return render(demoData());
    try {
      const r = await fetch(`https://discord.com/api/guilds/${encodeURIComponent(GUILD)}/widget.json`, { cache: 'no-store' });
      if (r.status === 403) throw new Error('Widget serwera jest wyłączony (Ustawienia serwera → Widget → Włącz widget serwera).');
      if (r.status === 404) throw new Error('Nie znaleziono serwera — sprawdź ID serwera w ustawieniach widgetu.');
      if (!r.ok) throw new Error('Discord API: HTTP ' + r.status);
      const j = await r.json();
      store.set('cache', { j, t: Date.now(), g: GUILD });
      render(j);
    } catch (e) {
      const c = store.get('cache', null);
      if (c && c.g === GUILD) render(c.j, e.message);
      else { render({ name: 'Discord', channels: [], members: [], presence_count: 0 }); showBanner(esc(e.message)); }
    }
  }

  function showBanner(html) {
    let b = document.querySelector('.banner');
    if (!html) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'banner'; document.body.appendChild(b); }
    b.innerHTML = html;
  }

  let filter = store.get('filter', 'all');
  let last = null;

  function render(d, staleMsg) {
    last = d;
    const members = d.members || [];
    const inVoice = members.filter(m => m.channel_id);

    // Serwer
    $('srvName').textContent = d.name || 'Discord';
    $('srvIcon').innerHTML = ICON.logo;
    $('srvSub').textContent = d.demo ? 'Wpisz ID serwera w ustawieniach widgetu' : (d.channels || []).length + ' kanałów głosowych';
    $('statOnline').textContent = d.presence_count ?? members.length;
    $('statVoice').textContent = inVoice.length;
    const join = $('join');
    if (d.instant_invite) { join.href = d.instant_invite; join.classList.remove('disabled'); }
    else { join.removeAttribute('href'); join.classList.add('disabled'); }
    const t = new Date();
    $('upd').textContent = (staleMsg ? '⚠ dane z pamięci · ' : 'Aktualizacja ') + pad(t.getHours()) + ':' + pad(t.getMinutes());

    // Kanały głosowe
    const chans = [...(d.channels || [])].sort((a, b) => a.position - b.position);
    const byCh = {};
    inVoice.forEach(m => (byCh[m.channel_id] = byCh[m.channel_id] || []).push(m));
    const active = chans.filter(c => byCh[c.id]);
    const idle = chans.filter(c => !byCh[c.id]);
    $('voiceCount').textContent = active.length ? `${active.length}/${chans.length} aktywne` : '';
    $('voiceList').innerHTML = !chans.length
      ? '<div class="vc-empty">Brak kanałów głosowych<br><small>lub widget serwera jest wyłączony</small></div>'
      : [...active, ...idle].map(c => {
          const us = byCh[c.id] || [];
          return `<div class="vc${us.length ? ' active' : ''}">
            <div class="vc-name">${ICON.speaker}<span>${esc(c.name)}</span>${us.length ? `<span class="n">${us.length}</span>` : ''}</div>
            ${us.length ? `<div class="vc-users">${us.map(m => `<div class="vu">${avatar(m, true)}<span class="nm">${esc(m.username)}</span><span class="ic">${(m.mute || m.self_mute) ? ICON.mute : ''}${(m.deaf || m.self_deaf) ? ICON.deaf : ''}</span></div>`).join('')}</div>` : ''}
          </div>`;
        }).join('');

    // Członkowie
    const order = { online: 0, idle: 1, dnd: 2, offline: 3 };
    let list = [...members].sort((a, b) => (!!b.channel_id - !!a.channel_id) || (!!b.game - !!a.game) || (order[a.status] - order[b.status]) || a.username.localeCompare(b.username, 'pl'));
    if (filter === 'game') list = list.filter(m => m.game);
    if (filter === 'voice') list = list.filter(m => m.channel_id);
    $('memCount').textContent = members.length;
    const chName = Object.fromEntries(chans.map(c => [c.id, c.name]));
    $('memList').innerHTML = list.length ? list.map(m => `
      <div class="m${m.channel_id ? ' in-voice' : ''}">${avatar(m)}
        <div class="info"><div class="nm">${esc(m.username)}</div>
          <div class="game">${m.game ? `Gra w <b>${esc(m.game.name)}</b>` : m.channel_id ? `🔊 ${esc(chName[m.channel_id] || 'kanał głosowy')}` : ({ online: 'Dostępny', idle: 'Zaraz wracam', dnd: 'Nie przeszkadzać' }[m.status] || '')}</div>
        </div></div>`).join('')
      : '<div class="vc-empty" style="grid-column:1/-1">Nikogo tu nie ma</div>';

    if (d.demo) showBanner('Tryb demo. Wpisz <b>ID serwera</b> w ustawieniach widgetu w iCUE i włącz widget w ustawieniach serwera Discord.');
    else if (staleMsg) showBanner('⚠ ' + esc(staleMsg));
    else showBanner('');
  }

  $('filters').querySelectorAll('button').forEach(b => {
    b.classList.toggle('active', b.dataset.f === filter);
    b.onclick = () => {
      filter = b.dataset.f; store.set('filter', filter);
      $('filters').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
      if (last) render(last);
    };
  });

  let lastGuild = null;
  window.edgeOnSettings = () => {
    const g = guildId();
    if (lastGuild !== null && g !== lastGuild) load();
    lastGuild = g;
  };

  edgeApplyTheme();
  load(); setInterval(load, REFRESH);
})();
