/* BGU Radio — אולפן פיקסלים. אפליקציה: ציור הסצנה, נגן, ויזואלייזר, ארכיון */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var Q = new URLSearchParams(location.search);
  var Av = window.BGUAvatar;

  /* ======================= נתוני תחנה ======================= */
  var station = {
    liveStreamUrl: 'https://bguradio.co/listen/bguradio/radio.mp3',
    nowPlayingUrl: 'https://bguradio.co/api/nowplaying/bguradio',
    scheduleUrl: 'https://bguradio.co/api/station/bguradio/schedule'
  };
  var schedule = [], schedFailed = false;   // לו"ז מהשרת: [{ name, start_timestamp, end_timestamp, is_now }]
  var corsOK = false;          // האם לשרת הסטרים יש CORS (אז אפשר לנתח את האודיו באמת)
  var hostsData = { hosts: {}, shows: [] };   // hosts.json: שדרנים + תוכניות שמקשרות ביניהם
  var playlistName = '';
  var songText = '', streamerName = '', isLiveHost = false, listenerCount = null;

  fetch('data/station.json').then(function (r) { return r.json(); }).then(function (s) {
    if (s.liveStreamUrl) station.liveStreamUrl = s.liveStreamUrl;
    if (s.nowPlayingUrl) station.nowPlayingUrl = s.nowPlayingUrl;
    if (s.scheduleUrl) station.scheduleUrl = s.scheduleUrl;
  }).catch(function () {}).then(function () { probeCors(); poll(); loadSchedule(); });

  /* ======================= לו"ז ======================= */
  var TZ = 'Asia/Jerusalem';
  var fmtTime = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  var fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  var fmtWeekday = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'numeric' });
  function hm(ts) { return fmtTime.format(new Date(ts * 1000)); }
  function dayLabel(ts) {
    var d = fmtDay.format(new Date(ts * 1000)), now = Date.now();
    if (d === fmtDay.format(new Date(now))) return 'היום';
    if (d === fmtDay.format(new Date(now + 864e5))) return 'מחר';
    return 'יום ' + fmtWeekday.format(new Date(ts * 1000));
  }
  function loadSchedule() {
    if (!station.scheduleUrl) return;
    fetch(station.scheduleUrl, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (rows) {
      var nowS = Date.now() / 1000;
      schedule = (Array.isArray(rows) ? rows : []).filter(function (x) { return x && x.end_timestamp > nowS; })
        .sort(function (a, b) { return a.start_timestamp - b.start_timestamp; });
      schedFailed = false; renderSchedule(); refreshText();
    }).catch(function () { schedFailed = true; renderSchedule(); });
  }
  setInterval(loadSchedule, 10 * 60 * 1000);
  function currentSlot() {
    var nowS = Date.now() / 1000;
    for (var i = 0; i < schedule.length; i++) if (schedule[i].start_timestamp <= nowS && schedule[i].end_timestamp > nowS) return i;
    return -1;
  }
  function renderSchedule() {
    var list = $('schedList'); list.textContent = '';
    function li(cls, txt) { var e = document.createElement('li'); e.className = cls; if (txt) e.textContent = txt; list.appendChild(e); return e; }
    if (!schedule.length) { li('sched-empty', schedFailed ? 'לא הצלחנו לטעון את הלו״ז כרגע.' : 'אין שידורים מתוכננים בקרוב.'); return; }
    var cur = currentSlot(), lastDay = '';
    schedule.slice(0, 30).forEach(function (x, i) {
      var day = dayLabel(x.start_timestamp);
      if (day !== lastDay) { li('sched-day', day); lastDay = day; }
      var row = li('sched-item' + (i === cur ? ' now' : ''));
      var t = document.createElement('time'); t.textContent = hm(x.start_timestamp) + '–' + hm(x.end_timestamp);
      var n = document.createElement('span'); n.setAttribute('dir', 'auto'); n.textContent = x.title || x.name || '';
      row.appendChild(t); row.appendChild(n);
    });
  }
  function nextInfo() {   // "עד 16:00 · אחר כך Reggae"
    var i = currentSlot();
    if (i < 0) return '';
    var nx = schedule[i + 1], s = 'עד ' + hm(schedule[i].end_timestamp);
    if (nx) s += ' · אחר כך ' + (nx.title || nx.name);
    return s;
  }

  var hostsReady = fetch('hosts.json').then(function (r) { return r.json(); }).then(function (h) {
    h = h || {};
    if (!h.hosts && !h.shows) h = { hosts: h, shows: [] };   // תאימות לפורמט הישן: שם -> דמות
    hostsData = { hosts: h.hosts || {}, shows: h.shows || [] };
  }).catch(function () {});

  function probeCors() {
    // אם אפשר לקרוא את הסטרים בבקשת CORS, נוכל לחבר Analyser אמיתי. אחרת הויזואלייזר מדומה.
    if (!window.AbortController) return;
    var ac = new AbortController();
    var to = setTimeout(function () { ac.abort(); }, 6000);
    fetch(station.liveStreamUrl, { mode: 'cors', signal: ac.signal }).then(function () {
      corsOK = true; clearTimeout(to); ac.abort();
    }).catch(function () { corsOK = false; });
  }

  function poll() {
    fetch(station.nowPlayingUrl, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (Array.isArray(j)) j = j[0];
      if (!j) return;
      var song = j.now_playing && j.now_playing.song;
      songText = song ? (song.text || [song.artist, song.title].filter(Boolean).join(' - ')) : '';
      var pl = j.now_playing && j.now_playing.playlist;
      playlistName = (typeof pl === 'string' ? pl : '') || '';
      var L = j.listeners;
      listenerCount = L ? (L.current != null ? L.current : (L.total != null ? L.total : null)) : null;
      var lv = j.live;
      isLiveHost = !!(lv && lv.is_live);
      streamerName = (lv && lv.streamer_name) || '';
      refreshText();
    }).catch(function () {});
  }
  setInterval(poll, 20000);

  /* ======================= שדרן/ית על הכיסא ======================= */
  function norm(x) { return (x || '').toString().trim().toLowerCase(); }
  function hostByName(n) {
    var key = norm(n); if (!key) return null;
    for (var name in hostsData.hosts) {
      if (norm(name) === key) { var cfg = Av.normalize(hostsData.hosts[name]); cfg.name = name; return { name: name, cfg: cfg }; }
    }
    return null;
  }
  function showByName(n) {
    var key = norm(n); if (!key) return null;
    for (var i = 0; i < hostsData.shows.length; i++) {
      var sh = hostsData.shows[i];
      if (norm(sh.name) === key || (sh.match || []).some(function (m) { return norm(m) === key; })) return sh;
    }
    return null;
  }
  // names: מועמדים לפי סדר עדיפות (שם שדרן/ית, שם תוכנית, פלייליסט...). מחזיר { name, cfg, show } או null
  function resolveHost(names) {
    var i, h, sh;
    for (i = 0; i < names.length; i++) { h = hostByName(names[i]); if (h) { h.show = showByName(names[i]); return h; } }
    for (i = 0; i < names.length; i++) {
      sh = showByName(names[i]);
      if (sh && sh.hosts) for (var k = 0; k < sh.hosts.length; k++) { h = hostByName(sh.hosts[k]); if (h) { h.show = sh; return h; } }
    }
    return null;
  }
  function currentHost() {
    if (Q.get('preview')) {
      try { var mine = JSON.parse(localStorage.getItem('bgu_host_avatar') || 'null'); if (mine) { var m = Av.normalize(mine); return { name: m.name, cfg: m }; } } catch (e) {}
    }
    var r = null;
    if (mode === 'episode' && epInfo) r = resolveHost([epInfo.host, epInfo.series]);
    else r = resolveHost(isLiveHost ? [streamerName, playlistName] : [playlistName]);
    return r || { name: Av.DEFAULT.name, cfg: Av.DEFAULT, show: null };
  }
  function currentHostCfg() { return currentHost().cfg; }
  function currentHostName() { return currentHost().name; }

  /* ======================= טקסטים וכפתורי נגן ======================= */
  var mode = 'live';           // 'live' | 'episode'
  var playing = false;
  var epInfo = null;
  var statusMsg = '';

  var lastNpKey = '';
  function setNp(label, song) {
    var el = $('np'), key = label + '|' + song;
    if (key === lastNpKey) return;
    lastNpKey = key;
    el.textContent = '';
    if (label) el.appendChild(document.createTextNode(label + (song ? '  ' : '')));
    if (song) { var b = document.createElement('bdi'); b.textContent = song; el.appendChild(b); }   // שיר באנגלית לא מבלבל את סדר המילים בעברית
    el.title = label + (song ? ' ' + song : '');
  }
  function refreshText() {
    var host = currentHost(), show = host.show;
    if (statusMsg) setNp(statusMsg, '');
    else if (mode === 'episode' && epInfo) setNp((playing ? '' : 'II ') + (epInfo.series ? epInfo.series + ' · ' : ''), epInfo.title || '');
    else if (isLiveHost) setNp('בשידור חי' + (show ? ' · ' + show.name : '') + (streamerName ? ' · ' : ''), streamerName);
    else if (songText) setNp(show ? show.name + ' · ' : '', songText);
    else setNp(playing ? 'משדרים עכשיו' : 'לחצו על ▶ כדי להאזין', '');
    // הדמות של בן־גוריון היא ברירת המחדל באולפן; לא מציגים אותו כשדרן כשאין שדרן/ית אמיתי/ת
    var known = host.name !== Av.DEFAULT.name;
    var live = mode === 'live', nx = live ? nextInfo() : '';
    var who = known ? ('באולפן: ' + host.name + (show ? ' · ' + show.name : '')) : (show ? show.name : (live ? playlistName : ''));
    $('hostTag').textContent = [who, nx].filter(Boolean).join(' · ');
    $('liveBack').hidden = mode !== 'episode';
    $('liveState').textContent = live ? (isLiveHost ? 'שידור חי מהאולפן' : 'שידור חי') : 'פרק מהארכיון';
    $('listeners').textContent = live && listenerCount != null ? '· ' + (listenerCount === 1 ? 'מאזין/ה אחד/ת' : listenerCount + ' מאזינים') : '';
    $('player').classList.toggle('is-live', live && playing);
    var icon = playing ? 'II' : '▶';
    $('play').textContent = icon;
    var label = playing ? 'השהיה' : 'הפעלה';
    $('play').setAttribute('aria-label', label);
    $('play').setAttribute('aria-pressed', playing ? 'true' : 'false');
    var backVisible = mode === 'episode';
    $('liveBack').classList.toggle('on', mode === 'live' && playing);
  }

  /* ======================= שמע: שידור חי ======================= */
  var audio = $('audio'), epAudio = $('epAudio');
  var actx = null, analyser = null, bins = null, analyserBad = false, zeroFrames = 0;

  function setupAnalyser() {
    if (actx || !corsOK) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      analyser = actx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      var src = actx.createMediaElementSource(audio);
      src.connect(analyser);
      analyser.connect(actx.destination);
      bins = new Uint8Array(analyser.frequencyBinCount);
    } catch (e) { actx = null; analyser = null; }
  }

  function playLive() {
    stopEpisode(true);
    mode = 'live'; epInfo = null; statusMsg = 'מתחבר לשידור…';
    if (corsOK) audio.crossOrigin = 'anonymous'; else audio.removeAttribute('crossorigin');
    audio.src = station.liveStreamUrl + (station.liveStreamUrl.indexOf('?') > -1 ? '&' : '?') + 't=' + Date.now();
    setupAnalyser();
    if (actx && actx.state === 'suspended') actx.resume();
    refreshText();
    var p = audio.play();
    if (p && p.catch) p.catch(function (err) {
      if (err && err.name === 'AbortError') return;
      playing = false; statusMsg = 'לא הצלחנו להתחבר לשידור. נסו שוב.'; refreshText();
    });
  }
  function stopLive() {
    audio.pause(); audio.removeAttribute('src'); audio.load();
    playing = false; statusMsg = ''; refreshText();
  }
  audio.addEventListener('playing', function () { playing = true; statusMsg = ''; refreshText(); updateMediaSession(); });
  audio.addEventListener('waiting', function () { if (mode === 'live' && playing) { statusMsg = 'טוען…'; refreshText(); } });
  audio.addEventListener('error', function () {
    if (!audio.getAttribute('src')) return;
    playing = false; statusMsg = 'אירעה שגיאה בחיבור לשידור. לחצו שוב להפעלה.'; refreshText();
  });

  /* ======================= שמע: פרקי ארכיון ======================= */
  function playEpisode(row) {
    if (playing && mode === 'live') stopLive();
    mode = 'episode'; epInfo = row; statusMsg = 'טוען פרק…';
    epAudio.src = row.audio;
    refreshText();
    var p = epAudio.play();
    if (p && p.catch) p.catch(function (err) {
      if (err && err.name === 'AbortError') return;
      playing = false; statusMsg = 'לא ניתן לנגן את הפרק כאן. אפשר לפתוח אותו מעמוד המקור.'; refreshText();
    });
  }
  function stopEpisode(silent) {
    if (!epAudio.getAttribute('src')) return;
    epAudio.pause(); epAudio.removeAttribute('src'); epAudio.load();
    if (!silent) { playing = false; refreshText(); }
  }
  epAudio.addEventListener('playing', function () { playing = true; statusMsg = ''; refreshText(); });
  epAudio.addEventListener('pause', function () { if (mode === 'episode' && epAudio.getAttribute('src')) { playing = false; refreshText(); } });
  epAudio.addEventListener('ended', function () { playing = false; refreshText(); });
  epAudio.addEventListener('error', function () {
    if (!epAudio.getAttribute('src')) return;
    playing = false; statusMsg = 'לא ניתן לנגן את הפרק כאן. אפשר לפתוח אותו מעמוד המקור.'; refreshText();
  });

  function togglePlay() {
    if (mode === 'episode' && epInfo) {
      if (epAudio.paused) { statusMsg = ''; var p = epAudio.play(); if (p && p.catch) p.catch(function () {}); }
      else epAudio.pause();
      return;
    }
    if (playing) stopLive(); else playLive();
  }
  $('play').addEventListener('click', togglePlay);
  function backToLive() { var already = mode === 'live' && playing; closeLib(true); if (!already) playLive(); }
  $('liveBack').addEventListener('click', backToLive);

  $('vol').addEventListener('input', function () { var v = this.value / 100; audio.volume = v; epAudio.volume = v; });
  audio.volume = epAudio.volume = 0.8;

  function updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: songText || 'שידור חי', artist: 'BGU Radio', album: 'רדיו אוניברסיטת בן־גוריון' });
    navigator.mediaSession.setActionHandler('play', function () { if (!playing) togglePlay(); });
    navigator.mediaSession.setActionHandler('pause', function () { if (playing) togglePlay(); });
  }
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space') return;
    var t = e.target.tagName;
    if (t === 'INPUT' || t === 'BUTTON' || t === 'A' || t === 'SELECT') return;
    e.preventDefault(); togglePlay();
  });

  /* ======================= צבעים, שעה ושמיים ======================= */
  function hex2(n) { n = Math.max(0, Math.min(255, n | 0)); return (n < 16 ? '0' : '') + n.toString(16); }
  function mix(a, b, t) {
    var A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
    return '#' + hex2(((A >> 16) & 255) * (1 - t) + ((B >> 16) & 255) * t) +
      hex2(((A >> 8) & 255) * (1 - t) + ((B >> 8) & 255) * t) +
      hex2((A & 255) * (1 - t) + (B & 255) * t);
  }
  function israelHour() {
    if (Q.get('hour') !== null && !isNaN(parseFloat(Q.get('hour')))) return parseFloat(Q.get('hour')) % 24;
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      var h = 0, m = 0;
      parts.forEach(function (p) { if (p.type === 'hour') h = parseInt(p.value, 10) % 24; if (p.type === 'minute') m = parseInt(p.value, 10); });
      return h + m / 60;
    } catch (e) { var d = new Date(); return d.getHours() + d.getMinutes() / 60; }
  }
  //        שעה   שמיים-למעלה  שמיים-למטה  אור  חמימות
  var KEYS = [
    [0,    '#070914', '#141b33', 0,    0],
    [4.5,  '#0a0f2c', '#2c2750', 0.05, 0],
    [5.8,  '#3b4a8a', '#ff9d7a', 0.4,  0.9],
    [7.5,  '#4ea8de', '#cfe9ff', 0.95, 0.2],
    [12,   '#2f80ed', '#a9d6ff', 1,    0],
    [16.3, '#3b82d6', '#ffe0a8', 0.95, 0.1],
    [17.6, '#4b3a86', '#ff8a5c', 0.55, 0.9],
    [18.8, '#1c1240', '#b24a5e', 0.2,  0.6],
    [20,   '#0b0e24', '#1a2342', 0.03, 0],
    [24,   '#070914', '#141b33', 0,    0]
  ];
  function skyAt(h) {
    var i = 0;
    while (i < KEYS.length - 2 && h >= KEYS[i + 1][0]) i++;
    var a = KEYS[i], b = KEYS[i + 1];
    var t = (h - a[0]) / (b[0] - a[0]);
    return { top: mix(a[1], b[1], t), bot: mix(a[2], b[2], t), light: a[3] + (b[3] - a[3]) * t, warm: a[4] + (b[4] - a[4]) * t };
  }
  var DAYC = ['#f2a24e', '#dc7a2a', '#b85a1b'];
  var NIGHTC = ['#8a4520', '#6a3217', '#4a220f'];   // הרים כתומים גם בלילה, רק כהים יותר
  var WARMC = ['#ff8f4f', '#e5622b', '#a8401d'];

  /* ======================= ספקטרום (ויזואלייזר) ======================= */
  var N = 48;
  function isActive() { return playing || !!Q.get('demo'); }   // ?demo=1 מדמה שידור פעיל
  var spec = new Float32Array(N).fill(0.3);   // הרים: זזים רק כשיש שמע
  var dspec = new Float32Array(N);             // אורות ומד רמה בחדר: תמיד חיים
  var bass = 0, midE = 0, highE = 0;

  function updateSpectrum(t) {
    var target = new Float32Array(N);
    var real = false;
    if (playing && mode === 'live' && analyser && !analyserBad) {
      analyser.getByteFrequencyData(bins);
      var sum = 0;
      for (var i = 0; i < bins.length; i++) sum += bins[i];
      if (sum === 0) { if (++zeroFrames > 120) analyserBad = true; } else { zeroFrames = 0; real = true; }
      if (real) {
        for (var k = 0; k < N; k++) {
          var idx = 1 + Math.floor(Math.pow(k / N, 1.6) * (bins.length * 0.8));
          target[k] = Math.pow(bins[Math.min(bins.length - 1, idx)] / 255, 1.25);
        }
      }
    }
    if (!real) {
      var pulse = 0.55 + 0.45 * Math.sin(t * 3.1);
      for (var j = 0; j < N; j++) {
        var f = (Math.sin(t * 1.7 + j * 0.55) + Math.sin(t * 2.9 + j * 1.3) + 2) / 4;
        var falloff = 1 - (j / N) * 0.5;
        target[j] = Math.max(0.05, f * pulse * falloff * 0.95);
      }
    }
    var b = 0, m = 0, h = 0;
    for (var s = 0; s < N; s++) {
      dspec[s] = target[s] > dspec[s] ? dspec[s] + (target[s] - dspec[s]) * 0.3 : Math.max(target[s], dspec[s] * 0.93);
      var goal = isActive() ? target[s] : 0.3;
      spec[s] = goal > spec[s] ? spec[s] + (goal - spec[s]) * 0.3 : Math.max(goal, spec[s] * 0.93);
      if (s < 8) b += dspec[s]; else if (s < 24) m += dspec[s]; else h += dspec[s];
    }
    bass = b / 8; midE = m / 16; highE = h / 24;
  }

  /* ======================= כלי ציור ======================= */
  var canvas = $('scene');
  var c = canvas.getContext('2d');
  var W = 0, H = 0, SC = 3, isMobile = false;
  function R(x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

  var FONT = {
    A: '010101111101101', B: '110101110101110', D: '110101101101110', G: '011100101101011', U: '101101101101111', I: '111010010010111', N: '101111111111101', O: '111101101101111', R: '110101110101101'
  };
  function text(str, x, y, col, k) {
    k = k || 1;
    for (var i = 0; i < str.length; i++) {
      var g = FONT[str[i]];
      if (g) for (var p = 0; p < 15; p++) if (g[p] === '1') R(x + ((p % 3) + i * 4) * k, y + Math.floor(p / 3) * k, k, k, col);
    }
  }
  function line(x0, y0, x1, y1, col) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
    for (;;) {
      R(x0, y0, 1, 1, col);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function disc(cx, cy, r, label, ang) {
    for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
      var d2 = dx * dx + dy * dy;
      if (d2 > r * r) continue;
      var d = Math.sqrt(d2), col;
      if (d <= r * 0.36) col = label; else col = (Math.floor(d) % 3 === 0) ? '#2a2a33' : '#0f0f14';
      if (d < 1) col = '#000';
      R(cx + dx, cy + dy, 1, 1, col);
    }
    var sx = cx + Math.cos(ang) * r * 0.7, sy = cy + Math.sin(ang) * r * 0.7;
    R(sx, sy, 1, 1, '#6b6b80'); R(cx - Math.cos(ang) * r * 0.7, cy - Math.sin(ang) * r * 0.7, 1, 1, '#4a4a5c');
  }

  /* ======================= החלון: שמיים והרי הערבה ======================= */
  function peak(x, k, seed) { return Math.pow(1 - Math.abs(Math.sin(x * k + seed)), 1.5); }   // פסגות חדות
  function ridge(xr, seed) {   // רכס מאוזן: הרים בגבהים דומים עם שינויים מתונים, בלי פסגות קיצוניות
    return 0.14 + 0.52 * peak(xr, 4.0, seed) + 0.26 * peak(xr, 9.0, seed * 1.7) + 0.08 * peak(xr, 21.0, seed * 2.3);
  }
  var holds = [];
  var LAYERS = [
    { scale: 1.0, seed: 1.2, react: 0.9, map: 'rev' },
    { scale: 0.82, seed: 3.5, react: 1.2, map: 'lin' },
    { scale: 0.6, seed: 5.8, react: 1.5, map: 'sym' }
  ];

  function windowScene(x, y, w, h, t, sky) {
    c.save();
    c.beginPath(); c.rect(x, y, w, h); c.clip();

    // שמיים בפסים
    var band = 3, nb = Math.ceil(h / band);
    for (var i = 0; i < nb; i++) R(x, y + i * band, w, band, mix(sky.top, sky.bot, Math.pow(i / nb, 0.9)));

    // כוכבים
    if (sky.light < 0.45) {
      var a = 1 - sky.light / 0.45;
      for (var s = 0; s < 34; s++) {
        var sx = (s * 53) % w, sy = (s * 29) % Math.floor(h * 0.55);
        if (((Math.floor(t * 2) + s) % 7) !== 0 && s / 34 < a + 0.1) R(x + sx, y + sy, 1, 1, s % 5 === 0 ? '#ffe9a8' : '#ffffff');
      }
    }

    // שמש / ירח
    var hr = israelHour();
    var isDay = hr >= 6 && hr < 18;
    var tt = isDay ? (hr - 6) / 12 : ((hr >= 18 ? hr - 18 : hr + 6) / 12);
    var bx = x + w * (0.08 + tt * 0.84);
    var by = y + h * 0.78 - Math.sin(Math.PI * tt) * h * 0.62;
    var r = Math.max(4, Math.round(Math.min(w, h) * 0.07));
    var body = isDay ? mix('#fff3b0', '#ffbe0b', 1 - sky.warm) : '#f1f4f8';
    if (isDay) { c.globalAlpha = 0.18; R(bx - r - 3, by - r - 3, 2 * r + 7, 2 * r + 7, '#fff3b0'); c.globalAlpha = 1; }
    for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) R(bx + dx, by + dy, 1, 1, body);
    if (!isDay) { R(bx - 2, by - 2, 2, 2, '#c9d1dc'); R(bx + 1, by + 1, 2, 2, '#c9d1dc'); R(bx + 2, by - 3, 1, 1, '#c9d1dc'); }

    // עננים
    var cloudCol = mix('#2b3350', '#ffffff', Math.min(1, sky.light + 0.15));
    for (var k = 0; k < 3; k++) {
      var cx = x + ((t * (2 + k) + k * 77) % (w + 60)) - 30, cy = y + h * (0.16 + k * 0.1);
      R(cx, cy, 22, 3, cloudCol); R(cx + 4, cy - 2, 12, 2, cloudCol); R(cx + 14, cy - 3, 6, 1, cloudCol);
    }

    // הרי הערבה בשכבות, בנויים מתאי בלוק. כל עמודה מגיבה לפס תדר משלה, ותאים כהים נשארים לרגע מאחורי השיא
    LAYERS.forEach(function (L, li) {
      var base = mix(NIGHTC[li], DAYC[li], sky.light);
      var col = mix(base, WARMC[li], sky.warm * 0.55);
      var lo = mix(col, '#000000', 0.38), hi = mix(col, '#ffffff', 0.12), ghost = mix(col, '#000000', 0.62), cap = mix(col, '#ffffff', 0.3);
      var nb = Math.floor(w / 5), off = (w - nb * 5) >> 1;
      if (!holds[li] || holds[li].length !== nb) holds[li] = new Float32Array(nb);
      for (var bi = 0; bi < nb; bi++) {
        var xr = (bi + 0.5) / nb, idx;
        if (L.map === 'sym') idx = Math.min(N - 1, Math.floor(Math.abs(xr - 0.5) * 2 * (N * 0.8)));
        else if (L.map === 'rev') idx = Math.min(N - 1, Math.floor((1 - xr) * (N - 1)));
        else idx = Math.min(N - 1, Math.floor(xr * (N - 1)));
        var hh = Math.min(h * 0.8, h * L.scale * ridge(xr, L.seed) * (0.8 + spec[idx] * 0.34));
        var rows = Math.floor(hh / 4);
        holds[li][bi] = Math.max(rows, holds[li][bi] - 0.08);
        var hold = Math.round(holds[li][bi]), bx = x + off + bi * 5;
        for (var r = rows; r < hold; r++) R(bx, y + h - (r + 1) * 4, 4, 3, ghost);
        R(bx, y + h - rows * 4, 4, rows * 4, lo);   // רקע כהה בין התאים: העמודה נקראת כהר מלא
        for (var r2 = 0; r2 < rows; r2++) {
          var cy = y + h - (r2 + 1) * 4;
          R(bx, cy, 4, 3, r2 === rows - 1 ? cap : col);
          R(bx, cy, 4, 1, hi);
        }
      }
    });
    c.restore();
  }

  /* ======================= מיקסר ======================= */
  var PRESET = [0.7, 0.5, 0.8, 0.4, 0.6, 0.75, 0.55, 0.65];
  function mixer(x, y, w, h, ch, seed, t, crossfader) {
    R(x - 1, y - 1, w + 2, h + 2, '#000');
    R(x, y, w, h, '#4a4f57'); R(x, y, w, 1, '#8a919b'); R(x, y + h - 1, w, 1, '#23262b');
    var big = h >= 60, pad = h >= 40 ? 3 : 2, top = y + pad;
    if (big) {   // מסך ספקטרום מרכזי
      var sh = Math.max(20, Math.min(40, Math.round(h * 0.26)));
      ledBars(x + pad, top, w - pad * 2, sh, t, 3);
      top += sh + 3;
    }
    var masterW = (big && w >= 110) ? 20 : 0;
    var cw = (w - pad * 2 - masterW) / ch;
    var kr = h >= 60 ? 3 : (h >= 34 ? 2 : 1);
    var ks = cw >= 14 ? 4 : 3;
    var bottomReserve = crossfader ? 9 : 1;
    var KC = ['#adb5bd', '#ff8a1f', '#4ea8de'];
    for (var i = 0; i < ch; i++) {
      var cx0 = Math.round(x + pad + i * cw);
      var idx = Math.min(N - 1, Math.floor((i + 0.5) / ch * N * 0.7));
      var vu = dspec[idx];
      var pos = Math.max(0.05, Math.min(0.95, PRESET[(i + seed) % 8] + (dspec[idx] - 0.3) * 0.2));
      for (var j = 0; j < kr; j++) {
        var kx = cx0 + Math.floor((cw - ks) / 2) - 1, ky = top + j * (ks + 2);
        var kc = big ? KC[j % 3] : '#adb5bd';
        R(kx, ky, ks, ks, kc); R(kx, ky, ks, 1, mix(kc, '#ffffff', 0.5));
        var ang = (PRESET[(i + j + seed) % 8] * 4.4) - 2.2 + Math.sin(t * 0.9 + i * 1.3 + j) * 0.5;
        R(kx + Math.round((ks - 1) / 2 + Math.sin(ang) * 1), ky + Math.round((ks - 1) / 2 - Math.cos(ang) * 1), 1, 1, '#1d1e2c');
      }
      var fy0 = top + kr * (ks + 2) + 1, fy1 = y + h - pad - bottomReserve;
      var len = Math.max(6, fy1 - fy0);
      var fx = cx0 + Math.floor(cw / 2) - 1;
      R(fx, fy0, 2, len, '#0d0912');
      var capY = fy1 - 3 - pos * (len - 3);
      R(fx - 2, capY, 6, 3, '#e9ecef'); R(fx - 2, capY + 1, 6, 1, '#b0b5bd');
      var nseg = Math.max(3, Math.floor(len / 2)), lit = Math.round(vu * nseg);
      var lx = cx0 + Math.min(Math.floor(cw) - 2, Math.floor(cw / 2) + 3);
      for (var sgm = 0; sgm < nseg; sgm++) {
        var on = sgm < lit, ratio = sgm / nseg;
        var lc = on ? (ratio > 0.8 ? '#e63946' : (ratio > 0.55 ? '#f1c40f' : '#2ecc71')) : '#23262b';
        R(lx, fy1 - 1 - sgm * 2, 1, 1, lc);
      }
      if (big) R(cx0 + Math.floor(cw / 2) - 1, fy0 - 2, 2, 1, ((Math.floor(t * 2) + i) % 4 === 0) ? '#ff8a1f' : '#3a2a12');
    }
    if (masterW) {   // מאסטר: שני מדי רמה וכפתור גדול
      var mx = x + w - pad - masterW + 3, fy0m = top + 12, fy1m = y + h - pad - bottomReserve;
      disc(mx + 6, top + 5, 4, '#ff8a1f', t * 0.7);
      var lvls = [Math.min(1, (bass * 0.6 + midE * 0.6) * 1.4), Math.min(1, (midE * 0.8 + highE * 0.8) * 1.4)];
      for (var m = 0; m < 2; m++) {
        var segs = Math.max(4, Math.floor((fy1m - fy0m) / 2)), on2 = Math.round(lvls[m] * segs);
        for (var q = 0; q < segs; q++) {
          var rr = q / segs;
          R(mx + m * 7, fy1m - 1 - q * 2, 5, 1, q < on2 ? (rr > 0.8 ? '#e63946' : (rr > 0.55 ? '#f1c40f' : '#2ecc71')) : '#23262b');
        }
      }
    }
    if (crossfader) {
      var cy = y + h - 6;
      R(x + pad + 2, cy, w - pad * 2 - 4, 2, '#0d0912');
      var cp = 0.5 + Math.sin(t * 0.6) * 0.3;
      R(x + pad + 2 + cp * (w - pad * 2 - 12), cy - 2, 8, 6, '#e9ecef');
    }
  }
  var foamCache = {};
  function foam(x, y, w, h, tint) {
    x = Math.round(x); y = Math.round(y); w = Math.floor(w / 8) * 8; h = Math.floor(h / 8) * 8;
    if (w < 8 || h < 8) return;
    var key = w + 'x' + h + (tint ? 't' : 'g'), cv = foamCache[key];
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      var g = cv.getContext('2d'), n = 8;
      var pal = tint ? ['#c9742f', '#a65a22', '#6e3a14', '#4a260c'] : ['#5d646e', '#454b54', '#2a2e34', '#181a1e'];   // למעלה, שמאל, ימין, למטה
      for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) {
        var u = xx % n, v = yy % n, m = n - 1;
        var col = (v < u && v < m - u) ? pal[0] : (u < v && u < m - v) ? pal[1] : (u > v && u > m - v) ? pal[2] : pal[3];
        if (u === m || v === m) col = '#0d0e10';
        g.fillStyle = col; g.fillRect(xx, yy, 1, 1);
      }
      foamCache[key] = cv;
    }
    R(x - 1, y - 1, w + 2, h + 2, '#0d0e10');
    c.drawImage(cv, x, y);
  }
  function ceiling(w, hgt) {
    R(0, 0, w, hgt, '#30353b');
    for (var xx = 0; xx < w; xx += 18) R(xx, 0, 1, hgt, '#1c1f23');
    for (var yy = 6; yy < hgt; yy += 8) R(0, yy, w, 1, '#1c1f23');
    R(0, hgt, w, 1, '#0d0e10'); R(0, hgt + 1, w, 2, '#5a6068');
  }
  function ledBars(x, y, w, h, t, bw) {   // מסך ספקטרום LED כמו באקולייזר אמיתי
    R(x - 1, y - 1, w + 2, h + 2, '#000'); R(x, y, w, h, '#0b0c0e');
    var n = Math.floor(w / (bw + 1)), step = 3, rows = Math.floor(h / step);
    for (var i = 0; i < n; i++) {
      var idx = Math.min(N - 1, Math.floor(i / n * N * 0.85));
      var lv = Math.max(1, Math.round(Math.min(1, dspec[idx] * 1.15) * rows));
      for (var r = 0; r < lv; r++) {
        var rr = r / rows;
        var col = rr < 0.5 ? mix('#d9561a', '#ff9a3c', rr / 0.5) : mix('#ff9a3c', '#ff4d6d', (rr - 0.5) / 0.5);
        R(x + i * (bw + 1), y + h - (r + 1) * step, bw, 2, col);
      }
    }
  }
  function vine(x0, yBot, yTop, flip, t) {   // צמח מטפס על הקיר לצד החלון
    var G = ['#2a9d8f', '#1f7a6f', '#3fbf8a'];
    for (var y = yBot; y > yTop; y--) {
      var sway = Math.sin(y * 0.22 + t * 0.9) * 0.8;
      var px = x0 + flip * (Math.sin(y * 0.16) * 3 + sway);
      R(px, y, 1, 1, '#1b5e4f');
      if ((yBot - y) % 6 === 3) {
        var side = ((yBot - y) / 6 | 0) % 2 ? 1 : -1, c1 = G[((yBot - y) / 6 | 0) % 3];
        R(px + side * 2, y - 1, 3, 2, c1); R(px + side * 4, y - 2, 2, 2, c1); R(px + side * 2, y - 2, 2, 1, mix(c1, '#ffffff', 0.25));
      }
    }
  }
  function shelf(x, y, w) {   // מדף עץ עם תומכים
    R(x - 1, y - 1, w + 2, 5, '#0d0e10');
    R(x, y, w, 3, '#a8683a'); R(x, y, w, 1, '#d49a64'); R(x, y + 2, w, 1, '#6b3f1f');
    R(x + 3, y + 3, 2, 4, '#6b3f1f'); R(x + w - 5, y + 3, 2, 4, '#6b3f1f');
  }
  function standRecord(x, shelfY, col, t) {   // תקליט עומד על מדף: הוויניל מציץ מהעטיפה
    disc(x + 10, shelfY - 7, 5, '#ff8a1f', t * 0.6);
    R(x - 1, shelfY - 14, 14, 14, '#0d0e10'); R(x, shelfY - 13, 12, 12, col);
    R(x, shelfY - 13, 12, 2, mix(col, '#ffffff', 0.35)); R(x + 2, shelfY - 5, 8, 2, mix(col, '#000000', 0.45));
  }
  function plant(px, py, s) {   // צמח עציץ רגיל
    R(px - 3 * s, py - 4 * s, 6 * s, 4 * s, '#b5502a'); R(px - 3 * s, py - 4 * s, 6 * s, s, '#d9743f'); R(px - 4 * s, py - 5 * s, 8 * s, s, '#d9743f');
    var base = py - 5 * s;
    [[-12, -14, '#2a9d8f'], [-7, -19, '#1f7a6f'], [-2, -22, '#3fbf8a'], [3, -21, '#2a9d8f'], [8, -17, '#1f7a6f'], [12, -11, '#3fbf8a']].forEach(function (L) {
      line(px, base, px + L[0] * s / 2, base + L[1] * s / 2, L[2]);
      line(px + 1, base, px + 1 + L[0] * s / 2, base + L[1] * s / 2, L[2]);
      R(px + L[0] * s / 2 - 2, base + L[1] * s / 2 - 1, 5, 4, L[2]);
      R(px + L[0] * s / 2 - 1, base + L[1] * s / 2 - 1, 2, 1, mix(L[2], '#ffffff', 0.3));
    });
    return base;
  }
  // דגלים על מקל שננעץ באדמה של העציץ: py = גובה האדמה, ph = אורך המקל, dir = לאיזה צד הבד מתנופף
  function flagIL(px, py, t, ph, dir) {   // דגל ישראל קטן
    ph = ph || 8; dir = dir || 1;
    R(px, py - ph, 1, ph, '#d8c8a0');
    for (var i = 0; i < 7; i++) {
      var wob = Math.round(Math.sin(t * 3 + i * 0.7) * (i / 7));
      for (var r = 0; r < 5; r++) R(px + dir * (1 + i), py - ph + r + wob, 1, 1, (r === 0 || r === 4) ? '#0038b8' : '#ffffff');
      if (i === 3) R(px + dir * (1 + i), py - ph + 2 + wob, 1, 1, '#0038b8');
    }
  }
  /* שלט ניאון כתום כמו במועדון: צינור עם ליבה בהירה, הילה כתומה על הקיר, ואות אחת שמהבהבת */
  var NEON = {   // כל אות היא קווים על רשת 4x6
    B: [[0,0,0,6],[0,0,3,0],[3,0,4,1],[4,1,4,2],[4,2,3,3],[0,3,3,3],[3,3,4,4],[4,4,4,5],[4,5,3,6],[3,6,0,6]],
    G: [[4,1,3,0],[3,0,1,0],[1,0,0,1],[0,1,0,5],[0,5,1,6],[1,6,3,6],[3,6,4,5],[4,5,4,3],[4,3,2,3]],
    U: [[0,0,0,5],[0,5,1,6],[1,6,3,6],[3,6,4,5],[4,5,4,0]],
    R: [[0,6,0,0],[0,0,3,0],[3,0,4,1],[4,1,4,2],[4,2,3,3],[3,3,0,3],[2,3,4,6]],
    A: [[0,6,0,2],[0,2,2,0],[2,0,4,2],[4,2,4,6],[0,4,4,4]],
    D: [[0,0,0,6],[0,0,2,0],[2,0,4,2],[4,2,4,4],[4,4,2,6],[2,6,0,6]],
    I: [[2,0,2,6],[1,0,3,0],[1,6,3,6]],
    O: [[1,0,3,0],[3,0,4,1],[4,1,4,5],[4,5,3,6],[3,6,1,6],[1,6,0,5],[0,5,0,1],[0,1,1,0]]
  };
  function thick(x0, y0, x1, y1, w, col) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy, o = Math.floor(w / 2);
    for (;;) {
      R(x0 - o, y0 - o, w, w, col);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function neonWord(str, x, y, u, t, big, flickerIdx) {
    for (var i = 0; i < str.length; i++) {
      var g = NEON[str[i]]; if (!g) continue;
      var lx = x + i * 6 * u;
      var off = i === flickerIdx && (Math.sin(t * 11.3) + Math.sin(t * 6.7 + 1.3) + Math.sin(t * 2.1)) > 2.15;   // הבהוב לא סדיר
      var pass = off ? [[big ? 2 : 1, 1, '#4a2410']] :
        big ? [[6, 0.08, '#ff6a00'], [4, 0.18, '#ff7a1a'], [2, 1, '#ff8a2a'], [1, 1, '#ffe0b5']]
            : [[4, 0.12, '#ff6a00'], [2, 0.3, '#ff7a1a'], [1, 1, '#ffc283']];
      pass.forEach(function (P) {
        c.globalAlpha = P[1];
        g.forEach(function (sg) { thick(lx + sg[0] * u, y + sg[1] * u, lx + sg[2] * u, y + sg[3] * u, P[0], P[2]); });
      });
      c.globalAlpha = 1;
    }
  }
  function neonSign(x, y, w, t) {   // מחזיר את הגובה
    var u1 = Math.max(1.2, Math.min(3, (w - 6) / 16)), u2 = Math.max(1, Math.min(u1 * 0.62, (w - 6) / 28));
    var w1 = 16 * u1, w2 = 28 * u2, h1 = 6 * u1, h2 = 6 * u2, gap = Math.max(3, Math.round(u1 * 1.6)), h = h1 + gap + h2;
    var cx = x + w / 2;
    // הילה רכה על הקיר
    c.globalAlpha = 0.07; R(cx - w1 / 2 - 6, y - 5, w1 + 12, h + 10, '#ff7a1a'); R(cx - w1 / 2 - 2, y - 2, w1 + 4, h + 4, '#ff7a1a'); c.globalAlpha = 1;
    // תפסנים קטנים וכבל שיורד למטה
    R(cx - w1 / 2 + 1, y - 3, 2, 2, '#5a5f68'); R(cx + w1 / 2 - 3, y - 3, 2, 2, '#5a5f68');
    neonWord('BGU', Math.round(cx - w1 / 2), y, u1, t, true, -1);
    neonWord('RADIO', Math.round(cx - w2 / 2), Math.round(y + h1 + gap), u2, t, false, 4);
    return h;
  }
  function flagAt(px, py, t, ph, dir) {   // דגל גאווה קטן נעוץ בעציץ
    ph = ph || 9; dir = dir || 1;
    R(px, py - ph, 1, ph, '#d8c8a0');
    var cols = ['#e40303', '#ff8c00', '#ffed00', '#008026', '#004dff', '#750787'];
    for (var cx2 = 0; cx2 < 7; cx2++) {
      var wob = Math.round(Math.sin(t * 3.2 + cx2 * 0.7) * (cx2 / 7));
      for (var r = 0; r < 6; r++) R(px + dir * (1 + cx2), py - ph + r + wob, 1, 1, cols[r]);
    }
  }
  function pottedPlant(px, shelfY, s, t) {   // עציץ על מדף, עם שני הדגלים נעוצים באדמה ובולטים מעל העלים
    var soil = plant(px, shelfY, s);
    var leafTop = 11 * s;   // גובה העלים מעל האדמה
    flagAt(px + s, soil, t, leafTop + 9, 1);
    flagIL(px - s, soil, t, leafTop + 4, -1);
  }
  function radioBox(x, shelfY, w, t) {   // רדיו טרנזיסטור קטן על המדף
    var h = 17; w = Math.max(16, Math.min(w, 24));
    R(x - 1, shelfY - h - 1, w + 2, h + 1, '#0d0e10'); R(x, shelfY - h, w, h, '#c3562a'); R(x, shelfY - h, w, 1, '#e48553');
    for (var gy = shelfY - h + 3; gy < shelfY - 3; gy += 2) R(x + 2, gy, Math.round(w * 0.45), 1, '#7a3318');
    var dx = x + Math.round(w * 0.6);
    R(dx, shelfY - h + 3, w - (dx - x) - 2, 5, '#f4e3c1'); R(dx + 1 + Math.round((Math.sin(t * 0.4) + 1) * 2), shelfY - h + 3, 1, 5, '#e63946');
    R(dx + 1, shelfY - 7, 3, 3, '#2a2e34'); R(x + w - 5, shelfY - 7, 3, 3, '#2a2e34');   // כפתורים
    R(x + w - 4, shelfY - h - 5, 1, 5, '#8a919b');   // אנטנה
  }
  function record(cx, cy, r, label, t) {   // תקליט תלוי על הקיר: עטיפה צבעונית עם הוויניל שמציץ ממנה
    var sz = 2 * r + 4, sx = cx - r - 4, sy = cy - r - 2;
    R(cx - 1, sy - 4, 2, 4, '#8a919b');
    R(sx - 1, sy - 1, sz + 2, sz + 2, '#0d0e10'); R(sx, sy, sz, sz, label);
    R(sx, sy, sz, 2, mix(label, '#ffffff', 0.35)); R(sx + 2, sy + sz - 6, sz - 4, 2, mix(label, '#000000', 0.45));
    disc(cx + 5, cy, r, '#ff8a1f', t * 0.6);
  }
  function onAirSign(cx, sy, t) {   // השלט תמיד פועל: זוהר פועם והבהוב קצר
    var on = (t % 3.2) < 2.7, sx = cx - 18;
    R(sx - 1, sy - 1, 38, 13, '#000');
    R(sx, sy, 36, 11, on ? '#e63946' : '#6a1f26');
    c.globalAlpha = 0.14 + 0.1 * Math.sin(t * 3); if (on) R(sx - 5, sy - 4, 46, 21, '#ff5a5a'); c.globalAlpha = 1;
    text('ON AIR', sx + 6, sy + 3, on ? '#fff' : '#a05058', 1);
  }
  function popFilter(px, py) {     // מסנן פופ מעל המיקרופון
    for (var dy = -5; dy <= 5; dy++) for (var dx = -4; dx <= 4; dx++) {
      var e = (dx * dx) / 16 + (dy * dy) / 30;
      if (e <= 1 && e > 0.62) R(px + dx, py + dy, 1, 1, '#0d0e10');
      else if (e <= 0.62 && ((dx + dy) & 1) === 0) R(px + dx, py + dy, 1, 1, 'rgba(180,190,200,.35)');
    }
  }
  function rack(rx, ry, t) {
    R(rx - 1, ry - 1, 26, 40, '#000'); R(rx, ry, 24, 38, '#2c3038');
    for (var u = 0; u < 3; u++) {
      var uy = ry + 2 + u * 12;
      R(rx + 1, uy, 22, 10, '#3d424b'); R(rx + 1, uy, 22, 1, '#6d747f');
      for (var l = 0; l < 4; l++) {
        var on = ((Math.floor(t * 4) + l + u) % 3 !== 0);
        R(rx + 3 + l * 3, uy + 3, 2, 2, on ? (l > 2 ? '#ff8a1f' : '#4dff7c') : '#1a1c20');
      }
      R(rx + 16, uy + 3, 4, 4, '#9aa3ad');
    }
  }
  function cat(cx, cy, t) {
    var f = '#15171a';
    R(cx, cy - 7, 10, 7, f); R(cx + 7, cy - 12, 6, 6, f);
    R(cx + 7, cy - 14, 2, 2, f); R(cx + 11, cy - 14, 2, 2, f);
    R(cx + 9, cy - 10, 1, 1, '#4dff7c'); R(cx + 11, cy - 10, 1, 1, '#4dff7c');
    var tw = Math.round(Math.sin(t * 1.6) * 1.2);
    R(cx - 2, cy - 4 + tw, 3, 2, f); R(cx - 4, cy - 6 + tw, 2, 3, f);
  }
  function floorAndDesk(deskTop, t) {
    // שטיח אולפן כהה
    R(0, deskTop + 26, W, H - deskTop - 26, '#1f2226');
    for (var xp = 0; xp < W; xp += 4) R(xp, deskTop + 28, 1, H - deskTop - 28, '#262a2f');
    R(0, deskTop + 26, W, 2, '#0d0e10');
    // שולחן קונסולה
    R(0, deskTop, W, 26, '#343940'); R(0, deskTop, W, 2, '#6a717b'); R(0, deskTop + 13, W, 1, '#23262b');
    R(0, deskTop + 24, W, 2, '#ff8a1f');
  }

  function drawDesktop(t, sky) {
    var wx = Math.round(W * 0.22), ww = Math.round(W * 0.56);
    var deskTop = Math.round(H * 0.69), k = 3, cx = Math.round(W / 2);

    var wall = mix('#1a1d21', '#3a4249', sky.light * 0.6);
    R(0, 0, W, H, wall);
    R(0, deskTop - 8, W, 8, mix(wall, '#000000', 0.35));

    var wy = Math.max(22, Math.round(H * 0.17)), wh = Math.round(H * 0.63) - wy;
    onAirSign(cx, 5, t);

    // חלון הזכוכית לחדר ההקלטה
    windowScene(wx, wy, ww, wh, t, sky);
    var fr = '#14161a';
    R(wx - 4, wy - 4, ww + 8, 4, fr); R(wx - 4, wy + wh, ww + 8, 4, fr); R(wx - 4, wy, 4, wh, fr); R(wx + ww, wy, 4, wh, fr);
    R(wx + ww / 2 - 1, wy, 3, wh, fr);
    R(wx - 4, wy - 4, ww + 8, 1, '#5a6068'); R(wx - 7, wy + wh + 4, ww + 14, 3, '#8a919b');
    c.globalAlpha = 0.07; R(wx + 4, wy, 10, wh, '#ffffff'); R(wx + 18, wy, 4, wh, '#ffffff'); c.globalAlpha = 1;

    // רמקולים
    var spW = 22, spH = 28, spL = Math.round(W * 0.06), spR = W - spL - spW, spTop = deskTop - spH + 4;
    function speaker(sxp) {
      R(sxp - 1, spTop - 1, spW + 2, spH + 2, '#000'); R(sxp, spTop, spW, spH, '#23262b');
      R(sxp + spW / 2 - 2, spTop + 4, 4, 4, '#3d424b');
      var rr = Math.round(5 + bass * 3);
      for (var dy = -rr; dy <= rr; dy++) for (var dx = -rr; dx <= rr; dx++) {
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d <= rr) R(sxp + spW / 2 + dx, spTop + 18 + dy, 1, 1, d < rr * 0.35 ? '#8a919b' : (Math.floor(d) % 2 ? '#3d424b' : '#2d3138'));
      }
    }

    // שני הקירות: מדף אחד בכל צד, באותו גובה, מעל הרמקולים.
    // משמאל עציץ גבוה עם הדגלים, מימין רדיו. שלט ה־LED תלוי בקיר הימני, בגובה ראש החלון.
    var xl0 = Math.round(W * 0.03), aw = wx - 12 - xl0, rx = wx + ww + 12;
    var shLow = spTop - 6;
    shelf(xl0, shLow, aw); shelf(rx, shLow, aw);
    pottedPlant(xl0 + Math.round(aw / 2), shLow, 2, t);
    radioBox(rx + Math.round((aw - 22) / 2), shLow, 22, t);
    neonSign(rx, wy + 3, aw, t);
    speaker(spL); speaker(spR);

    // צמחים מטפסים משני צידי החלון
    vine(wx - 9, deskTop - 10, wy - 2, 1, t);
    vine(wx + ww + 9, deskTop - 10, wy - 2, -1, t);

    // כיסא ושדרן/ית
    R(cx - 19, deskTop - 20 * k + 4, 38, 20 * k, '#000');
    R(cx - 18, deskTop - 20 * k + 5, 36, 20 * k - 1, '#2d3138');
    R(cx - 12, deskTop - 20 * k - 2, 24, 7, '#000'); R(cx - 11, deskTop - 20 * k - 1, 22, 6, '#3d424b');
    Av.draw(c, currentHostCfg(), cx - 8 * k, deskTop - 19 * k, k, isActive(), t);

    // שולחן הקונסולה
    R(0, deskTop, W, H - deskTop, '#343940'); R(0, deskTop, W, 2, '#6a717b'); R(0, deskTop + 12, W, 1, '#23262b');
    R(0, deskTop + 13, W, 2, '#ff8a1f');

    // שני מיקסרים זהים
    var botPad = 3;
    var mw = Math.round(Math.min(W * 0.2, 120)), my = deskTop + 14, mh = Math.max(24, Math.min(40, H - botPad - my));
    mixer(cx - 26 - mw, my, mw, mh, 5, 0, t, false);
    mixer(cx + 26, my, mw, mh, 5, 3, t, false);

    // מיקרופון נמוך על זרוע: לא מסתיר את הפנים
    R(cx + 36, deskTop + 8, 8, 3, '#111');
    R(cx + 39, deskTop - 6, 2, 15, '#222');
    line(cx + 40, deskTop - 6, cx + 31, deskTop - 11, '#222');
    R(cx + 25, deskTop - 17, 7, 10, '#000'); R(cx + 26, deskTop - 16, 5, 8, '#6c757d'); R(cx + 26, deskTop - 16, 5, 2, '#adb5bd');
    popFilter(cx + 22, deskTop - 12);
  }

  /* ======================= סצנת טלפון: חלון + שדרן/ית + מיקסר ======================= */
  function drawMobile(t, sky) {
    var wall = mix('#1a1d21', '#3a4249', sky.light * 0.6);
    R(0, 0, W, H, wall);
    var botPad = 3, topPad = 22;
    onAirSign(Math.round(W / 2), 5, t);
    var k = Math.max(2, Math.min(4, Math.floor(W / 36)));
    var mixH = Math.min(52, Math.round(H * 0.22));
    var wx = 4, ww = W - 8, wy = topPad + 6;
    var wh = Math.max(Math.round(H * 0.25), Math.min(Math.round(W * 1.1), H - botPad - mixH - 6 - wy - 12 - 16 * k));
    windowScene(wx, wy, ww, wh, t, sky);
    var fr = '#14161a';
    R(wx - 3, wy - 3, ww + 6, 3, fr); R(wx - 3, wy + wh, ww + 6, 3, fr); R(wx - 3, wy, 3, wh, fr); R(wx + ww, wy, 3, wh, fr);
    R(wx + ww / 2 - 1, wy, 2, wh, fr);
    R(wx - 4, wy + wh + 3, ww + 8, 3, '#8a919b');

    var deskTop = wy + wh + 12 + 22 * k - 6 * k;
    deskTop = Math.min(deskTop, H - botPad - 40);
    var cx = Math.round(W / 2);
    // משמאל מדף עם העציץ והדגלים, מימין שלט ה־LED במקום מדף
    var fy = wy + wh + 12, fh = deskTop - fy - 4, fw = cx - 9 * k - 8;
    if (fh > 30 && fw > 22) {
      var sy = fy + fh - 8;
      shelf(3, sy, fw - 3);
      pottedPlant(3 + Math.round((fw - 3) / 2), sy, 1, t);
      neonSign(W - fw, fy + 4, fw - 3, t);
    }
    // כיסא + שדרן/ית
    R(cx - 9 * k, deskTop - 14 * k, 18 * k, 14 * k + 4, '#000');
    R(cx - 9 * k + 1, deskTop - 14 * k + 1, 18 * k - 2, 14 * k + 3, '#2d3138');
    Av.draw(c, currentHostCfg(), cx - 8 * k, deskTop - 19 * k, k, isActive(), t);
    // מיקרופון
    R(cx + 9 * k, deskTop - 10, 2, 12, '#222');
    R(cx + 8 * k - 1, deskTop - 14, 6, 8, '#000'); R(cx + 8 * k, deskTop - 13, 4, 6, '#9aa3ad');
    // שולחן + מיקסר
    R(0, deskTop, W, H - deskTop, '#343940');
    R(0, deskTop, W, 10, '#454b54'); R(0, deskTop, W, 2, '#6a717b'); R(0, deskTop + 10, W, 1, '#ff8a1f');
    var my = deskTop + 6, mh = Math.max(34, Math.min(H - my - botPad, mixH + Math.round(H * 0.1)));
    mixer(4, my, W - 8, mh, 5, 0, t, true);
  }

  /* ======================= גודל ולולאת הציור ======================= */
  var stage = $('stage'), lastSW = 0, lastSH = 0;
  function fitCanvas() {
    var sw = stage.clientWidth, sh = stage.clientHeight;
    if (sh < 200) return false;   // במצב רצועה לא מציירים את הסצנה
    isMobile = sh > sw * 0.9;   // סצנת טלפון רק כשהבמה גבוהה מרוחבה
    SC = isMobile ? Math.max(2, Math.round(sw / 125)) : Math.max(3, Math.round(sh / 165));
    var nw = Math.ceil(sw / SC), nh = Math.ceil(sh / SC);
    if (nw !== W || nh !== H) { W = nw; H = nh; canvas.width = W; canvas.height = H; }
    lastSW = sw; lastSH = sh;
    return true;
  }

  var last = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    if (ms - last < 33) return;   // ~30fps
    last = ms;
    var t = ms / 1000;
    updateSpectrum(t);
    var sky = skyAt(israelHour());
    if (document.body.classList.contains('lib')) return;
    if (!fitCanvas()) return;
    c.imageSmoothingEnabled = false;
    if (isMobile) drawMobile(t, sky); else drawDesktop(t, sky);
  }
  requestAnimationFrame(frame);

  /* ======================= תוכניות קודמות ======================= */
  var lib = [], filtered = [], shown = 0, PAGE = 48, libLoaded = false;

  function fmtDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
    return m ? (m[3] + '.' + m[2] + '.' + m[1]) : '';
  }
  function loadLibrary() {
    if (libLoaded) return; libLoaded = true;
    hostsReady.then(function () { return fetch('data/library.json'); }).then(function (r) { return r.json(); }).then(function (rows) {
      lib = rows.filter(function (x) { return x.kind === 'episode' && x.audio; });
      var freq = {};
      lib.forEach(function (x) { if (x.series) freq[x.series] = (freq[x.series] || 0) + 1; });
      Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 60).forEach(function (s) {
        var o = document.createElement('option'); o.value = s; o.textContent = s + ' (' + freq[s] + ')'; $('series').appendChild(o);
      });
      applyFilters();
    }).catch(function () { $('count').textContent = 'לא ניתן לטעון את הארכיון כרגע.'; });
  }
  function applyFilters() {
    var q = $('q').value.trim().toLowerCase(), s = $('series').value, order = $('sort').value;
    filtered = lib.filter(function (x) {
      if (s && x.series !== s) return false;
      if (!q) return true;
      return ((x.title || '') + ' ' + (x.series || '') + ' ' + (x.host || '') + ' ' + (x.description || '')).toLowerCase().indexOf(q) > -1;
    });
    filtered.sort(function (a, b) { return order === 'old' ? (a.date || '').localeCompare(b.date || '') : (b.date || '').localeCompare(a.date || ''); });
    shown = 0; $('grid').textContent = '';
    $('count').textContent = filtered.length ? ('נמצאו ' + filtered.length + ' פרקים') : 'לא נמצאו פרקים לחיפוש הזה.';
    renderMore();
  }
  function renderMore() {
    var end = Math.min(filtered.length, shown + PAGE), frag = document.createDocumentFragment();
    for (var i = shown; i < end; i++) frag.appendChild(card(filtered[i]));
    $('grid').appendChild(frag); shown = end;
    $('more').hidden = shown >= filtered.length;
  }
  function card(row) {
    var d = document.createElement('article'); d.className = 'card';
    if (row.artwork) {
      var img = document.createElement('img'); img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.onerror = function () { img.remove(); }; img.src = row.artwork; d.appendChild(img);
    }
    var hh = resolveHost([row.host, row.series]);
    if (hh) {
      var bd = document.createElement('canvas'); bd.className = 'badge'; bd.width = 24; bd.height = 30; bd.title = hh.name; bd.setAttribute('role', 'img'); bd.setAttribute('aria-label', 'שדרן/ית: ' + hh.name);
      var bc = bd.getContext('2d');
      bc.fillStyle = '#2a2e34'; bc.fillRect(0, 0, 24, 30);
      Av.draw(bc, hh.cfg, 4, 3, 1, false, 0);
      d.appendChild(bd);
    }
    var body = document.createElement('div'); body.className = 'body';
    var t = document.createElement('div'); t.className = 't'; t.setAttribute('dir', 'auto'); t.textContent = row.title || '';
    var m = document.createElement('div'); m.className = 'm';
    m.textContent = [row.series, row.host, fmtDate(row.date)].filter(Boolean).join(' · ');
    var rowEl = document.createElement('div'); rowEl.className = 'row';
    var p = document.createElement('button'); p.type = 'button'; p.className = 'btn small primary'; p.textContent = '▶ נגן'; p.setAttribute('aria-label', 'נגן את הפרק: ' + (row.title || row.series || ''));
    p.addEventListener('click', function () { playEpisode(row); });
    var a = document.createElement('a'); a.className = 'btn small'; a.textContent = '↗ מקור'; a.setAttribute('aria-label', 'מקור הפרק (נפתח בלשונית חדשה)'); a.href = row.source; a.target = '_blank'; a.rel = 'noopener';
    rowEl.appendChild(p); rowEl.appendChild(a);
    body.appendChild(t); body.appendChild(m); body.appendChild(rowEl); d.appendChild(body);
    return d;
  }
  var debounce;
  $('q').addEventListener('input', function () { clearTimeout(debounce); debounce = setTimeout(applyFilters, 160); });
  $('series').addEventListener('change', applyFilters);
  $('sort').addEventListener('change', applyFilters);
  $('more').addEventListener('click', renderMore);

  function openLib(push) {
    document.body.classList.add('lib');
    $('library').hidden = false;
    window.scrollTo(0, 0);
    loadLibrary();
    $('libBtn').textContent = 'אולפן'; $('libBtn').setAttribute('aria-expanded', 'true');
    if (push) history.pushState({ lib: 1 }, '', '#archive');
  }
  function closeLib(push) {
    document.body.classList.remove('lib');
    $('library').hidden = true;
    $('toTop').hidden = true;
    $('libBtn').textContent = 'ארכיון'; $('libBtn').setAttribute('aria-expanded', 'false');
    window.scrollTo(0, 0);
    if (push && location.hash === '#archive') history.pushState({}, '', location.pathname + location.search);
  }
  $('libBtn').addEventListener('click', function () { if (document.body.classList.contains('lib')) closeLib(true); else openLib(true); });
  window.addEventListener('popstate', function () { if (location.hash === '#archive') openLib(false); else closeLib(false); });
  window.addEventListener('scroll', function () { $('toTop').hidden = !document.body.classList.contains('lib') || window.scrollY < 240; }, { passive: true });
  $('toTop').addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  function setSched(open) {
    $('sched').hidden = !open; $('schedBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    $('schedBtn').classList.toggle('on', open);
    if (open) renderSchedule();
  }
  $('schedBtn').addEventListener('click', function (e) { e.stopPropagation(); setSched($('sched').hidden); });
  $('schedClose').addEventListener('click', function () { setSched(false); $('schedBtn').focus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('sched').hidden) { setSched(false); $('schedBtn').focus(); } });
  document.addEventListener('click', function (e) { if (!$('sched').hidden && !$('sched').contains(e.target)) setSched(false); });
  if (window.ResizeObserver) {
    var playerRO = new ResizeObserver(function () { document.documentElement.style.setProperty('--player-h', $('player').offsetHeight + 'px'); });
    playerRO.observe($('player'));
  }

  if (location.hash === '#archive') openLib(false);
  refreshText();
})();
