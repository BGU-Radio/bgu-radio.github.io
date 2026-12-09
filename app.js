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
  var schedule = [];   // לו"ז מהשרת: [{ name, start_timestamp, end_timestamp, is_now }]
  var hostsData = { hosts: {}, shows: [] };   // hosts.json: שדרנים + תוכניות שמקשרות ביניהם
  var playlistName = '';
  var songText = '', streamerName = '', isLiveHost = false, listenerCount = null;

  fetch('data/station.json').then(function (r) { return r.json(); }).then(function (s) {
    if (s.liveStreamUrl) station.liveStreamUrl = s.liveStreamUrl;
    if (s.nowPlayingUrl) station.nowPlayingUrl = s.nowPlayingUrl;
    if (s.scheduleUrl) station.scheduleUrl = s.scheduleUrl;
  }).catch(function () {}).then(function () { poll(); loadSchedule(); });

  /* ======================= לו"ז ======================= */
  var TZ = 'Asia/Jerusalem';
  var fmtTime = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  function hm(ts) { return fmtTime.format(new Date(ts * 1000)); }
  function loadSchedule() {
    if (!station.scheduleUrl) return;
    fetch(station.scheduleUrl, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (rows) {
      var nowS = Date.now() / 1000;
      schedule = (Array.isArray(rows) ? rows : []).filter(function (x) { return x && x.end_timestamp > nowS; })
        .sort(function (a, b) { return a.start_timestamp - b.start_timestamp; });
      refreshText();
    }).catch(function () {});
  }
  setInterval(loadSchedule, 10 * 60 * 1000);
  function currentSlot() {
    var nowS = Date.now() / 1000;
    for (var i = 0; i < schedule.length; i++) if (schedule[i].start_timestamp <= nowS && schedule[i].end_timestamp > nowS) return i;
    return -1;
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
  // השמע מתנגן ישר מנגן <audio> רגיל, בלי לעבור דרך Web Audio: זה הכי אמין בכל הדפדפנים (במיוחד אייפון)
  function playLive() {
    stopEpisode(true);
    mode = 'live'; epInfo = null; statusMsg = 'מתחבר לשידור…';
    audio.removeAttribute('crossorigin');
    audio.src = station.liveStreamUrl + (station.liveStreamUrl.indexOf('?') > -1 ? '&' : '?') + 't=' + Date.now();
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
    // מדי הרמה בחדר זזים בתנועה מדומה; השמע עצמו לא עובר ניתוח
    {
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
    A: '010101111101101', B: '110101110101110', D: '110101101101110', G: '011100101101011', U: '101101101101111', I: '111010010010111', N: '101111111111101', O: '111101101101111', R: '110101110101101',
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
    5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111', ':': '000010000010000'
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
  /* ======================= נוף הערבה מהחלון =======================
     ארבע שכבות מאחור לקדימה: הרי אדום המשוננים והחיוורים באופק, מצוקים שטוחי ראש,
     גבעות עם שכבות סלע (כמו בתמנע), ודיונות חול עם עץ שיטה. ככל שהשכבה רחוקה יותר היא קרובה יותר לצבע השמיים. */
  var landCache = {};
  function landTops(w, h) {
    var key = w + 'x' + h;
    if (landCache[key]) return landCache[key];
    var L = [[], [], [], []];
    for (var i = 0; i < w; i++) {
      var r = i / w;
      var jag = 0.5 * Math.sin(r * 7.1 + 1.3) + 0.3 * Math.sin(r * 15.7 + 0.4) + 0.2 * Math.abs(Math.sin(r * 31 + 2));
      L[0][i] = Math.round(h * (0.44 - jag * 0.1));
      var m = Math.min(1, Math.max(0, (Math.sin(r * 4.6 + 2.2) + 0.15) * 2.4));   // ראש שטוח ומדרון תלול
      L[1][i] = Math.round(h * (0.7 - m * 0.13 + 0.008 * Math.sin(r * 47)));
      L[2][i] = Math.round(h * (0.8 - (0.5 + 0.3 * Math.sin(r * 5.3 + 0.7) + 0.2 * Math.sin(r * 11 + 3)) * 0.07));
      L[3][i] = Math.round(h * (0.9 - (0.5 + 0.5 * Math.sin(r * 3.4 + 4.1)) * 0.045));
    }
    return (landCache[key] = L);
  }
  // ההרים הם גם המאזן: כל שכבה קופצת לפי פס תדר אחר (רחוקה = באס, קרובה = גבוהים), ונרגעת כשאין שמע
  var LAND_AMP = [0.14, 0.09, 0.055, 0.025], liveBuf = [], landSpec = new Float32Array(N).fill(0.3);
  function liveTops(top, li, w, h) {
    var out = liveBuf[li] && liveBuf[li].length === w ? liveBuf[li] : (liveBuf[li] = new Int16Array(w));
    var amp = h * LAND_AMP[li];
    for (var i = 0; i < w; i++) {
      var xr = i / Math.max(1, w - 1), f;
      if (li === 0) f = (1 - Math.abs(xr - 0.5) * 2) * 0.35;           // הרים רחוקים: באס, הכי גבוה באמצע
      else if (li === 1) f = 0.1 + xr * 0.4;
      else if (li === 2) f = 0.3 + (1 - xr) * 0.45;
      else f = 0.6 + Math.abs(xr - 0.5) * 0.6;
      var fi = Math.min(N - 1.001, f * (N - 1)), k = Math.floor(fi), fr = fi - k;
      var lev = landSpec[k] * (1 - fr) + landSpec[k + 1] * fr;
      out[i] = Math.max(1, Math.round(top[i] - (lev - 0.3) * amp * 1.4));
    }
    return out;
  }
  function landscape(x, y, w, h, sky, sunX) {
    for (var q = 0; q < N; q++) landSpec[q] += (spec[q] - landSpec[q]) * 0.035;   // נשימה איטית ורגועה במקום קפיצות
    var T = landTops(w, h), n = 1 - sky.light, warm = sky.warm;
    var DAY = ['#d9a487', '#c86a3c', '#9a4728', '#e7b46c'], NIGHT = ['#3c3856', '#3a2b40', '#2a1f2e', '#4a3c46'], SUNSET = ['#c98a8a', '#d0603a', '#8f3a24', '#e09a5a'];
    for (var li = 0; li < 4; li++) {
      var base = mix(mix(DAY[li], SUNSET[li], warm * 0.7), NIGHT[li], Math.min(1, n * 1.15));
      if (li === 0) base = mix(base, sky.bot, 0.35);       // ערפל של מרחק
      if (li === 1) base = mix(base, sky.bot, 0.12);
      var shade = mix(base, '#000000', 0.22), lit = mix(base, '#ffffff', 0.16), stripe = mix(base, '#000000', 0.12);
      var top = liveTops(T[li], li, w, h);
      for (var i = 0; i < w; i++) {
        var ty = top[i], prev = top[Math.max(0, i - 1)], next = top[Math.min(w - 1, i + 1)];
        var facesSun = (x + i < sunX) ? next < ty : prev < ty;   // מדרון שפונה אל השמש
        var away = (x + i < sunX) ? next > ty + 1 : prev > ty + 1;
        R(x + i, y + ty, 1, h - ty, away && li < 3 ? shade : base);
        if (li === 1 || li === 2) for (var sy = ty + 3; sy < h; sy += 3) if (((sy + (i >> 3)) % 6) < 1) R(x + i, y + sy, 1, 1, stripe);   // שכבות סלע
        if (!away && li < 3) R(x + i, y + ty, 1, 1, lit);
        if (li === 3 && (i * 7 + ty) % 11 === 0) R(x + i, y + ty + 2, 1, 1, mix(base, '#ffffff', 0.25));   // גרגרי חול
      }
    }
    acacia(x + Math.round(w * 0.74), y + T[3][Math.round(w * 0.74)], Math.max(1, Math.round(w / 90)), n);
  }
  function acacia(ax, ay, s, n) {   // עץ שיטה: גזע מתפצל וצמרת שטוחה
    var trunk = mix('#4a3020', '#1a1418', n), leaf = mix('#5f7a3a', '#1e2a22', n), leafHi = mix('#7d9a4a', '#2a3a2c', n);
    R(ax, ay - 7 * s, s, 7 * s, trunk);
    line(ax, ay - 5 * s, ax - 3 * s, ay - 8 * s, trunk); line(ax, ay - 6 * s, ax + 3 * s, ay - 9 * s, trunk);
    R(ax - 7 * s, ay - 10 * s, 14 * s, 2 * s, leaf); R(ax - 5 * s, ay - 11 * s, 10 * s, s, leaf); R(ax - 4 * s, ay - 11 * s, 6 * s, s, leafHi);
    c.globalAlpha = 0.25; R(ax - 6 * s, ay, 12 * s, 1, '#000'); c.globalAlpha = 1;
  }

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

    landscape(x, y, w, h, sky, bx);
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
  function neonWord(str, x, y, u, t, big, flickerIdx, sp) {
    sp = sp || 6;
    for (var i = 0; i < str.length; i++) {
      var g = NEON[str[i]]; if (!g) continue;
      var lx = x + i * sp * u;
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
  function neonSign(x, y, w, t, maxH) {   // מחזיר את הגובה; נכנס גם ברוחב וגם בגובה שיש לו
    // שורה אחת: BGU RADIO. רק אם הקיר צר מדי (טלפון) חוזרים לשתי שורות
    var sp = 6, u = (w - 4) / 52;
    if (u < 1 && w - 4 >= 44) { sp = 5; u = 1; }   // קיר צר: אותיות קצת יותר צפופות, עדיין שורה אחת
    if (u >= 1) {
      u = u >= 2 ? 2 : 1;   // קנה מידה שלם: אחרת הקווים נמרחים והאותיות לא נקראות
      var lw = (8 * sp + 4) * u, lh = 6 * u, lx = Math.round(x + (w - lw) / 2);
      var px0 = lx - 3, py0 = y - 3, pw = Math.round(lw + 6), ph = Math.round(lh + 6);
      c.globalAlpha = 0.10; R(px0, py0, pw, ph, '#cfe6ff'); c.globalAlpha = 0.18; R(px0, py0, pw, 1, '#ffffff'); c.globalAlpha = 1;
      [[px0 + 1, py0 + 1], [px0 + pw - 2, py0 + 1], [px0 + 1, py0 + ph - 2], [px0 + pw - 2, py0 + ph - 2]].forEach(function (q) { R(q[0], q[1], 1, 1, '#b8bec6'); });
      neonWord('BGU RADIO', lx, y, u, t, u >= 2, 8, sp);
      return Math.round(lh);
    }
    var u1 = Math.max(1.2, Math.min(2.2, (w * 0.72 - 6) / 16));
    if (maxH) u1 = Math.max(1, Math.min(u1, (maxH - 3) / (6 + 1.6 + 6 * 0.62)));
    var u2 = Math.max(1, Math.min(u1 * 0.62, (w - 6) / 28));
    var w1 = 16 * u1, w2 = 28 * u2, h1 = 6 * u1, h2 = 6 * u2, gap = Math.max(3, Math.round(u1 * 1.6)), h = h1 + gap + h2;
    var cx = x + w / 2;
    // לוח אקריליק שקוף שמוחזק על הקיר בארבעה ברגי מרחק; השנאי מוסתר מאחוריו
    var bx0 = Math.round(cx - w1 / 2 - 3), by0 = y - 3, bw = Math.round(w1 + 6), bh = Math.round(h + 6);
    c.globalAlpha = 0.10; R(bx0, by0, bw, bh, '#cfe6ff'); c.globalAlpha = 0.18; R(bx0, by0, bw, 1, '#ffffff'); c.globalAlpha = 1;
    [[bx0 + 1, by0 + 1], [bx0 + bw - 2, by0 + 1], [bx0 + 1, by0 + bh - 2], [bx0 + bw - 2, by0 + bh - 2]].forEach(function (q) { R(q[0], q[1], 1, 1, '#b8bec6'); });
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
    flagAt(px + s, soil, t, leafTop + 3, 1);   // דגלים נמוכים: מציצים מעל העלים בלי לגעת במה שמעליהם
    flagIL(px - s, soil, t, leafTop - 1, -1);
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

  /* ======================= החדר: חוקים שהסצנה שומרת עליהם =======================
     1. כל חפץ נשען על משהו: מדף, שולחן, תקרה או קיר, ויש לו צל מגע מתחתיו.
     2. מקור אור אחד: החלון. הקיר בהיר ליד החלון וכהה בפינות; בלילה הניאון וה־ON AIR מאירים.
     3. פרספקטיבה של נקודה אחת: תקרה למעלה, קירות צד שנסוגים פנימה, שולחן שהמשטח שלו נראה מלמעלה.
     4. לכל חפץ יש סיבה להיות באולפן: ספוגים אקוסטיים, רמקולי מוניטור, מחשב, כוס קפה ודפי תסריט. */

  function glow(cx, cy, rx, ry, rgb, a) {   // הילת אור עגולה ורכה, מתווספת לצבעים שמתחתיה
    if (a <= 0.005) return;
    c.save(); c.globalCompositeOperation = 'lighter';
    c.translate(cx, cy); c.scale(1, ry / rx);
    var g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(0.45, 'rgba(' + rgb + ',' + (a * 0.4) + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g; c.fillRect(-rx, -rx, rx * 2, rx * 2);
    c.restore();
  }
  function studioClock(x, y) {   // שעון אולפן: השעה האמיתית בישראל בספרות LED אדומות, ופס שניות
    var hr = israelHour(), hh = Math.floor(hr), mm = Math.floor((hr - hh) * 60), sec = new Date().getSeconds();
    var str = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm, w = 22, h = 11;
    R(x - 1, y - 1, w + 2, h + 2, '#000'); R(x, y, w, h, '#120707');
    text(str, x + 2, y + 2, '#ff3b3b', 1);
    for (var i = 0; i < 20; i++) R(x + 1 + i, y + 8, 1, 1, i < Math.round(sec / 3) ? '#ff3b3b' : '#3a1010');
    glow(x + w / 2, y + h / 2, 16, 10, '255,60,60', 0.12);
  }
  function contact(x, y, w) {   // צל מגע מתחת לחפץ
    c.globalAlpha = 0.35; R(x - 1, y, w + 2, 1, '#000'); c.globalAlpha = 0.15; R(x - 2, y + 1, w + 4, 1, '#000'); c.globalAlpha = 1;
  }
  function room(cH, deskTop, sideW, lightX, sky) {   // תקרה, קירות צד וקיר אחורי עם אור מהחלון
    var lit = mix('#262a31', '#4a525c', sky.light), dark = mix('#121418', '#2a3038', sky.light);
    for (var x = 0; x < W; x += 2) {
      var d = Math.min(1, Math.abs(x - lightX) / (W * 0.55));
      R(x, cH, 2, deskTop - cH, mix(lit, dark, Math.pow(d, 1.25)));
    }
    // קירות צד (נסוגים): צבע כהה יותר וקו פינה
    var side = mix(dark, '#000000', 0.25);
    for (var y = 0; y < deskTop; y++) {
      var sw = y < cH ? Math.round(sideW * y / cH) : sideW;
      R(0, y, sw, 1, side); R(W - sw, y, sw, 1, side);
    }
    R(sideW, cH, 1, deskTop - cH, '#0d0e10'); R(W - sideW - 1, cH, 1, deskTop - cH, '#0d0e10');
    // תקרה עם אריחים אקוסטיים, וצל רך מתחתיה
    var ceil = mix('#1c1f23', '#2d3238', sky.light);
    for (var yy = 0; yy < cH; yy++) {
      var inset = Math.round(sideW * yy / cH);
      R(inset, yy, W - inset * 2, 1, ceil);
    }
    for (var tx = 8; tx < W; tx += 16) line(tx, 0, W / 2 + (tx - W / 2) * 0.86, cH - 1, mix(ceil, '#000000', 0.3));   // קווי אריחים שמתכנסים למרכז
    R(sideW, cH, W - sideW * 2, 1, '#0d0e10');
    c.globalAlpha = 0.25; R(sideW, cH + 1, W - sideW * 2, 2, '#000'); c.globalAlpha = 0.12; R(sideW, cH + 3, W - sideW * 2, 2, '#000'); c.globalAlpha = 1;
    // צל בפינה שבין הקיר לשולחן
    c.globalAlpha = 0.3; R(0, deskTop - 3, W, 3, '#000'); c.globalAlpha = 1;
  }
  function hangingSign(cx, cH, sy, t) {   // שלט ON AIR תלוי מהתקרה על שני מוטות, עם כבל
    R(cx - 14, cH, 1, sy - cH, '#5a6068'); R(cx + 13, cH, 1, sy - cH, '#5a6068');
    R(cx - 16, cH, 5, 1, '#5a6068'); R(cx + 11, cH, 5, 1, '#5a6068');
    line(cx + 18, sy + 4, cx + 22, cH, '#0d0e10');
    onAirSign(cx, sy, t);
  }
  function windowFrame(wx, wy, ww, wh) {   // חלון שקוע בקיר: משקוף, עומק, אדן וצל תחתיו
    var fr = '#14161a';
    R(wx - 4, wy - 4, ww + 8, 4, fr); R(wx - 4, wy + wh, ww + 8, 4, fr); R(wx - 4, wy, 4, wh, fr); R(wx + ww, wy, 4, wh, fr);
    R(wx + Math.floor(ww / 2) - 1, wy, 3, wh, fr);
    c.globalAlpha = 0.35; R(wx, wy, ww, 2, '#000'); R(wx, wy, 2, wh, '#000'); c.globalAlpha = 1;   // עומק המשקוף
    c.globalAlpha = 0.07; R(wx + 4, wy, 8, wh, '#ffffff'); R(wx + 15, wy, 3, wh, '#ffffff'); c.globalAlpha = 1;   // השתקפות
    R(wx - 8, wy + wh + 4, ww + 16, 3, '#8a919b'); R(wx - 8, wy + wh + 4, ww + 16, 1, '#b8bec6');   // אדן
    c.globalAlpha = 0.3; R(wx - 8, wy + wh + 7, ww + 16, 2, '#000'); c.globalAlpha = 1;
  }
  function trailingVine(x, y, len, dir, t, reach) {   // פוטוס: יוצא מהאדמה בתוך העציץ, עולה מעל השפה ונשפך למטה
    var G = ['#2a9d8f', '#1f7a6f', '#3fbf8a'];
    reach = reach || 6;
    for (var j = 0; j <= reach; j++) {   // קשת קטנה מעל שפת העציץ
      var ay = y - Math.round(Math.sin(Math.PI * j / reach) * 3);
      R(x + dir * j, ay, 1, 1, '#1b5e4f');
      if (j === Math.round(reach / 2)) { R(x + dir * j - 1, ay - 2, 3, 2, G[2]); R(x + dir * j - 1, ay - 2, 2, 1, mix(G[2], '#ffffff', 0.25)); }
    }
    x += dir * reach; y += 1;
    for (var i = 0; i < len; i++) {
      var sway = Math.sin(t * 0.8 + i * 0.25) * (i / len) * 1.5;
      var px = x + dir * (Math.min(i, 4) + Math.sin(i * 0.3) * 1.2) + sway, py = y + i;
      R(px, py, 1, 1, '#1b5e4f');
      if (i % 4 === 2) {
        var side = (i / 4 | 0) % 2 ? 1 : -1, c1 = G[(i / 4 | 0) % 3];
        R(px + side * 1, py, 3, 2, c1); R(px + side * 1, py, 2, 1, mix(c1, '#ffffff', 0.25));
      }
    }
    R(x + dir * 4 + Math.sin(t * 0.8 + len * 0.25) * 1.5 - 1, y + len, 3, 3, G[0]);
  }
  function looper(x, y, w, h, t, seed) {   // לופר בחזית השולחן: רשת כפתורים צבעוניים שנדלקים בקצב, וכפתורי הקלטה/ניגון
    var PAD = ['#ff3b6b', '#ffb020', '#3fd0ff', '#7dff5a', '#b56bff', '#ff7a1a'];
    R(x - 1, y - 1, w + 2, h + 2, '#000');
    R(x, y, w, h, '#4a4f57'); R(x, y, w, 1, '#8a919b'); R(x, y + h - 1, w, 1, '#23262b');
    var ps = h >= 36 ? 4 : 3, gap = 1, step = ps + gap;
    var foot = 6;   // שורת כפתורי שליטה בתחתית
    var cols = Math.floor((w - 4) / step), rows = Math.floor((h - 4 - foot) / step);
    var ox = x + Math.floor((w - cols * step + gap) / 2), oy = y + 3;
    var beat = Math.floor(t * 2.2), act = isActive();
    for (var r = 0; r < rows; r++) for (var q = 0; q < cols; q++) {
      var col = PAD[(q + r * 2 + seed) % PAD.length];
      var on = act ? (q === beat % cols || ((q * 7 + r * 13 + seed * 5 + (beat >> 1)) % 6) < 2) : ((q * 3 + r + seed) % 5 === 0);
      R(ox + q * step, oy + r * step, ps, ps, on ? col : mix(col, '#000000', 0.7));
      if (on) R(ox + q * step, oy + r * step, ps - 1, 1, mix(col, '#ffffff', 0.45));
    }
    var fy = y + h - foot + 1;   // הקלטה, ניגון, עצירה
    R(ox, fy, 4, 3, act && (t % 1) < 0.5 ? '#ff3b3b' : '#5a1a1a'); R(ox + 6, fy, 4, 3, act ? '#7dff5a' : '#1f4a1f'); R(ox + 12, fy, 4, 3, '#adb5bd');
    for (var i = 0; i < 3; i++) { var kx = x + w - 6 - i * 6; R(kx, fy, 4, 3, '#23262b'); R(kx + 1, fy, 2, 1, PAD[(i + seed) % 6]); }
  }
  function monitorBack(x, deskY, w, h) {   // מסך המחשב של השדר/ית, רואים את הגב שלו
    glow(x + w / 2, deskY - 5 - h / 2, w * 0.9, h * 0.9, '127,208,255', 0.10);   // אור המסך על הקיר שמאחוריו
    R(x + w / 2 - 2, deskY - 5, 4, 5, '#2a2e34'); R(x + w / 2 - 6, deskY - 2, 12, 2, '#3a3e45');
    R(x - 1, deskY - 5 - h - 1, w + 2, h + 2, '#0d0e10'); R(x, deskY - 5 - h, w, h, '#3a3e45'); R(x, deskY - 5 - h, w, 1, '#5a6068');
    R(x + 3, deskY - 5 - h + 3, 5, 3, '#ff8a1f');   // מדבקה של התחנה
    contact(x + w / 2 - 6, deskY, 12);
  }
  function mug(x, deskY, t) {   // כוס קפה עם אדים
    R(x - 1, deskY - 7, 7, 7, '#0d0e10'); R(x, deskY - 6, 5, 6, '#f4e3c1'); R(x, deskY - 6, 5, 1, '#ffffff'); R(x + 1, deskY - 4, 3, 1, '#ff8a1f');
    R(x + 5, deskY - 5, 2, 1, '#0d0e10'); R(x + 6, deskY - 4, 1, 2, '#0d0e10');
    c.globalAlpha = 0.35;
    for (var s = 0; s < 2; s++) { var o = Math.round(Math.sin(t * 2 + s * 2) * 1); R(x + 1 + s * 2 + o, deskY - 10 - s * 2, 1, 2, '#ffffff'); R(x + 2 + s * 2 - o, deskY - 13 - s * 2, 1, 2, '#ffffff'); }
    c.globalAlpha = 1;
    contact(x, deskY, 6);
  }
  function papers(x, deskY) {   // דפי תסריט על השולחן
    R(x, deskY - 2, 12, 2, '#d8d2c4'); R(x + 2, deskY - 3, 12, 2, '#f1ede4');
    R(x + 4, deskY - 3, 6, 1, '#9aa3ad');
  }
  function monitorSpeaker(x, deskY, w, h) {   // רמקול מוניטור שעומד על השולחן ופונה לשדר/ית
    R(x - 1, deskY - h - 1, w + 2, h + 1, '#000'); R(x, deskY - h, w, h, '#23262b'); R(x, deskY - h, w, 1, '#3d424b');
    R(x + w / 2 - 2, deskY - h + 3, 4, 4, '#3d424b');
    var rr = Math.max(3, Math.round(w * 0.24 + bass * 2)), cy = deskY - Math.round(h * 0.38);
    for (var dy = -rr; dy <= rr; dy++) for (var dx = -rr; dx <= rr; dx++) {
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= rr) R(x + w / 2 + dx, cy + dy, 1, 1, d < rr * 0.35 ? '#8a919b' : (Math.floor(d) % 2 ? '#3d424b' : '#2d3138'));
    }
    contact(x, deskY, w);
  }
  function micArm(cx, k, deskTop) {   // מיקרופון על זרוע שמהודקת לשולחן
    R(cx + 36, deskTop + 1, 8, 3, '#111');
    R(cx + 39, deskTop - 6, 2, 8, '#222');
    line(cx + 40, deskTop - 6, cx + 31, deskTop - 11, '#222');
    R(cx + 25, deskTop - 17, 7, 10, '#000'); R(cx + 26, deskTop - 16, 5, 8, '#6c757d'); R(cx + 26, deskTop - 16, 5, 2, '#adb5bd');
    popFilter(cx + 22, deskTop - 12);
  }
  function desk(deskTop, depth, sky, lightX, lightW) {   // משטח שולחן שנראה מלמעלה, קצה כתום, וחזית
    R(0, deskTop, W, depth, '#454b54'); R(0, deskTop, W, 1, '#6a717b');
    for (var x = 0; x < W; x += 9) R(x, deskTop + 2, 1, depth - 3, '#40464e');
    c.globalAlpha = 0.18 * sky.light; R(lightX - lightW / 2, deskTop + 1, lightW, depth - 1, '#fff3d0'); c.globalAlpha = 1;   // אור מהחלון על השולחן
    R(0, deskTop + depth, W, 2, '#ff8a1f'); R(0, deskTop + depth + 2, W, 1, '#8a3f0a');
    R(0, deskTop + depth + 3, W, H - deskTop - depth - 3, '#2a2e34');
    for (var p = 0; p < W; p += Math.max(40, Math.round(W / 6))) R(p, deskTop + depth + 3, 1, H, '#23262b');
  }
  function chairAndHost(cx, deskTop, k, t) {
    R(cx - 19, deskTop - 20 * k + 4, 38, 20 * k, '#000');
    R(cx - 18, deskTop - 20 * k + 5, 36, 20 * k - 1, '#2d3138');
    R(cx - 12, deskTop - 20 * k - 2, 24, 7, '#000'); R(cx - 11, deskTop - 20 * k - 1, 22, 6, '#3d424b');
    Av.draw(c, currentHostCfg(), cx - 8 * k, deskTop - 19 * k, k, isActive(), t);
  }
  function neonGlowOnWall(x, y, w, h, sky) {   // הניאון צובע את הקיר בכתום, חזק יותר בלילה
    glow(x + w / 2, y + h / 2, w * 0.95, h * 1.1, '255,122,26', 0.10 + 0.22 * (1 - sky.light));
  }

  function drawDesktop(t, sky) {
    var cx = Math.round(W / 2), k = 3;
    var cH = Math.max(10, Math.round(H * 0.075)), sideW = Math.max(8, Math.round(W * 0.035));
    var deskTop = Math.round(H * 0.69), depth = 12;
    var wx = Math.round(W * 0.25), ww = Math.round(W * 0.5);
    var wy = cH + 25, wh = Math.round(H * 0.6) - wy;   // רווח בין שלט ה־ON AIR למשקוף

    room(cH, deskTop, sideW, cx, sky);

    // ספוגים אקוסטיים משני צידי שלט ה־ON AIR, מעל החלון
    var fw = Math.floor((ww / 2 - 30) / 8) * 8;
    if (fw >= 16) { foam(cx - 26 - fw, cH + 5, fw, 8, false); foam(cx + 26, cH + 5, fw, 8, false); }
    hangingSign(cx, cH, cH + 3, t);

    windowScene(wx, wy, ww, wh, t, sky);
    windowFrame(wx, wy, ww, wh);

    var xl0 = sideW + 6, aw = wx - 12 - xl0, rx = wx + ww + 12;
    var shY = deskTop - 40, px = xl0 + Math.round(aw / 2);
    var deskY = deskTop + 7, spW = Math.max(14, Math.round(W * 0.06)), spH = Math.round(spW * 1.35);
    var nTop = cH + 7;
    // מדפים תמיד, חוץ ממסך צר מדי שאין בו מקום לניאון מעל הרדיו: אז העציץ עובר לעמוד על הרמקול והרדיו יורד
    var shelves = aw >= 32 && shY - 36 - nTop >= 16;
    // סימטריה: בראש הקיר השמאלי השעון, בראש הקיר הימני הניאון, ומתחת לשניהם מדפים
    studioClock(xl0 + Math.round(aw / 2) - 11, nTop + 2);

    if (shelves) {
      // קיר שמאל: מדף עם עציץ, דגלים, ופוטוס שנשפך למטה
      shelf(xl0, shY, aw);
      pottedPlant(px, shY, 2, t);
      trailingVine(px - 3, shY - 11, 20, -1, t, 7);
      trailingVine(px + 3, shY - 11, 14, 1, t + 1.7, 7);
      contact(px - 6, shY, 12);
      // קיר ימין: שלט ניאון, ומתחתיו מדף עם הרדיו
      var nx = rx - 6, nw = W - sideW - 3 - nx;   // הניאון מקבל את כל רוחב הקיר הימני
      var nh = neonSign(nx, nTop + 4, nw, t, shY - 36 - nTop);   // באותו גובה כמו השעון
      neonGlowOnWall(nx, nTop + 4, nw, nh, sky);
      shelf(rx, shY, aw);
      var rbx = rx + Math.round((aw - 22) / 2);
      radioBox(rbx, shY, 22, t);
      contact(rbx, shY, 22);
    } else {
      var nh2 = neonSign(rx - 6, nTop + 4, W - sideW - 3 - (rx - 6), t, deskY - spH - 16 - nTop);
      neonGlowOnWall(rx - 6, nTop + 4, W - sideW - 3 - (rx - 6), nh2, sky);
    }

    chairAndHost(cx, deskTop + 2, k, t);
    desk(deskTop, depth, sky, cx, ww);

    // על השולחן: רמקולים בקצוות, מסך ודפים משמאל, מיקרופון וקפה מימין
    monitorSpeaker(sideW + 4, deskY, spW, spH);
    monitorSpeaker(W - sideW - 4 - spW, deskY, spW, spH);
    if (!shelves) {   // העציץ עומד על הרמקול השמאלי
      var ppx = sideW + 4 + Math.round(spW / 2);
      pottedPlant(ppx, deskY - spH, 2, t);
      trailingVine(ppx + 3, deskY - spH - 11, 12, 1, t + 1.7, 7);
    }
    var mw = Math.max(22, Math.round(W * 0.09));
    monitorBack(cx - 34 - mw, deskY, mw, Math.round(mw * 0.62));
    papers(cx - 30, deskY + 2);
    micArm(cx, k, deskTop);
    mug(cx + 50, deskY + 1, t);

    // קונסולת השידור במרכז החזית
    var cw = Math.round(Math.min(W * 0.44, 190)), my = deskTop + depth + 6, mh = Math.max(24, Math.min(42, H - 3 - my));
    mixer(cx - Math.round(cw / 2), my, cw, mh, 8, 0, t, false);
    // מסך רחב: שני לופרים צבעוניים משני צידי הקונסולה
    var side = cx - Math.round(cw / 2) - 8 - (sideW + 4), lw = Math.min(70, side);
    if (lw >= 34) {
      looper(cx - Math.round(cw / 2) - 8 - lw, my, lw, mh, t, 0);
      looper(cx + Math.round(cw / 2) + 8, my, lw, mh, t, 3);
    }
  }

  /* ======================= סצנת טלפון: אותו חדר, מסודר לגובה ======================= */
  function drawMobile(t, sky) {
    var cx = Math.round(W / 2);
    var k = Math.max(2, Math.min(4, Math.floor(W / 36)));
    var cH = Math.max(8, Math.round(H * 0.035)), sideW = 4;
    var mixH = Math.min(52, Math.round(H * 0.22)), botPad = 3, depth = 8;
    var wx = 8, ww = W - 16, wy = cH + 25;
    var wh = Math.max(Math.round(H * 0.25), Math.min(Math.round(W * 1.05), H - botPad - mixH - 6 - depth - wy - 14 - 16 * k));
    var deskTop = Math.min(wy + wh + 12 + 16 * k, H - botPad - 40);

    room(cH, deskTop, sideW, cx, sky);
    hangingSign(cx, cH, cH + 3, t);
    windowScene(wx, wy, ww, wh, t, sky);
    windowFrame(wx, wy, ww, wh);

    // משמאל עציץ על מדף עם פוטוס, מימין ניאון עם כבל
    var fy = wy + wh + 12, fh = deskTop - fy - 4, fw = cx - 9 * k - 8;
    if (fh > 30 && fw > 22) {
      var sy = fy + fh - 10, px = 6 + Math.round((fw - 6) / 2);
      shelf(6, sy, fw - 6);
      pottedPlant(px, sy, 1, t);
      trailingVine(px - 2, sy - 6, 10, -1, t, 4);
      contact(px - 3, sy, 6);
      neonGlowOnWall(W - fw, fy + 4, fw - 6, fh - 12, sky);
      var nh = neonSign(W - fw, fy + 4, fw - 6, t);
    }
    chairAndHost(cx, deskTop + 2, k, t);
    desk(deskTop, depth, sky, cx, ww * 0.6);
    var deskY = deskTop + 5;
    R(cx + 9 * k, deskTop - 10, 2, 12, '#222');
    R(cx + 8 * k - 1, deskTop - 14, 6, 8, '#000'); R(cx + 8 * k, deskTop - 13, 4, 6, '#9aa3ad');
    mug(cx - 9 * k - 10, deskY, t);
    var my = deskTop + depth + 6, mh = Math.max(34, Math.min(H - my - botPad, mixH + Math.round(H * 0.1)));
    mixer(6, my, W - 12, mh, 5, 0, t, true);
  }

  /* ======================= גודל ולולאת הציור ======================= */
  var stage = $('stage'), lastSW = 0, lastSH = 0;
  function fitCanvas() {
    var sw = stage.clientWidth, sh = stage.clientHeight;
    if (sh < 200) return false;   // במצב רצועה לא מציירים את הסצנה
    isMobile = sh > sw * 0.9;   // סצנת טלפון רק כשהבמה גבוהה מרוחבה
    // החדר תמיד בגובה של כ־165 פיקסלים, כדי שבמסך נמוך ורחב שום דבר (כמו שלט ה־ON AIR) לא יימחץ או יוסתר
    SC = isMobile ? Math.max(2, Math.round(sw / 125)) : (sh >= 495 ? Math.round(sh / 165) : Math.max(1, sh / 165));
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
    $('library').scrollTop = 0;
    loadLibrary();
    $('libBtn').textContent = 'אולפן'; $('libBtn').setAttribute('aria-expanded', 'true');
    if (push) history.pushState({ lib: 1 }, '', '#archive');
  }
  function closeLib(push) {
    document.body.classList.remove('lib');
    $('library').hidden = true;
    $('toTop').hidden = true;
    $('libBtn').textContent = 'ארכיון'; $('libBtn').setAttribute('aria-expanded', 'false');
    if (push && location.hash === '#archive') history.pushState({}, '', location.pathname + location.search);
  }
  $('libBtn').addEventListener('click', function () { if (document.body.classList.contains('lib')) closeLib(true); else openLib(true); });
  window.addEventListener('popstate', function () { if (location.hash === '#archive') openLib(false); else closeLib(false); });
  $('library').addEventListener('scroll', function () { $('toTop').hidden = this.scrollTop < 240; }, { passive: true });
  $('toTop').addEventListener('click', function () { $('library').scrollTo({ top: 0, behavior: 'smooth' }); });

  if (window.ResizeObserver) {
    var playerRO = new ResizeObserver(function () { document.documentElement.style.setProperty('--player-h', $('player').offsetHeight + 'px'); });
    playerRO.observe($('player'));
  }

  if (location.hash === '#archive') openLib(false);
  refreshText();
})();
