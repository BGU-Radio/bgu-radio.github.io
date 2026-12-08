/* BGU Radio — אולפן פיקסלים. אפליקציה: ציור הסצנה, נגן, ויזואלייזר, ארכיון */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var Q = new URLSearchParams(location.search);
  var Av = window.BGUAvatar;

  /* ======================= נתוני תחנה ======================= */
  var station = {
    liveStreamUrl: 'https://bguradio.co/listen/bguradio/radio.mp3',
    nowPlayingUrl: 'https://bguradio.co/api/nowplaying/bguradio'
  };
  var corsOK = false;          // האם לשרת הסטרים יש CORS (אז אפשר לנתח את האודיו באמת)
  var hostsData = { hosts: {}, shows: [] };   // hosts.json: שדרנים + תוכניות שמקשרות ביניהם
  var playlistName = '';
  var songText = '', streamerName = '', isLiveHost = false, listenerCount = null;

  fetch('data/station.json').then(function (r) { return r.json(); }).then(function (s) {
    if (s.liveStreamUrl) station.liveStreamUrl = s.liveStreamUrl;
    if (s.nowPlayingUrl) station.nowPlayingUrl = s.nowPlayingUrl;
  }).catch(function () {}).then(function () { probeCors(); poll(); });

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
    el.style.animationDuration = Math.max(14, Math.round((label.length + song.length) * 0.45)) + 's';
    el.style.animationName = 'none'; void el.offsetWidth; el.style.animationName = '';
  }
  function refreshText() {
    var host = currentHost(), show = host.show;
    if (statusMsg) setNp(statusMsg, '');
    else if (mode === 'episode' && epInfo) setNp((playing ? '' : 'II ') + (epInfo.series ? epInfo.series + ' · ' : ''), epInfo.title || '');
    else if (isLiveHost) setNp('בשידור חי' + (show ? ' · ' + show.name : '') + (streamerName ? ' · ' : ''), streamerName);
    else if (songText) setNp((show ? show.name + ' · ' : '') + (playing ? 'עכשיו מתנגן:' : 'עכשיו בשידור:'), songText);
    else setNp(playing ? 'משדרים עכשיו · רדיו בן־גוריון' : 'רדיו בן־גוריון · באר שבע · לחצו להאזנה', '');
    $('hostTag').textContent = 'באולפן: ' + host.name + (show ? ' · ' + show.name : '');
    var icon = playing ? 'II' : '▶';
    $('play').textContent = icon;
    var label = playing ? 'השהיה' : 'הפעלה';
    $('play').setAttribute('aria-label', label);
    var backVisible = mode === 'episode';
    $('liveBack').hidden = !backVisible;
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
  function backToLive() { stopEpisode(true); closeLib(true); playLive(); }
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
  var spec = new Float32Array(N);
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
      spec[s] = target[s] > spec[s] ? spec[s] + (target[s] - spec[s]) * 0.3 : spec[s] * 0.93;   // עולה ויורד לאט, בלי רעד
      if (s < 8) b += spec[s]; else if (s < 24) m += spec[s]; else h += spec[s];
    }
    bass = b / 8; midE = m / 16; highE = h / 24;
  }

  /* ======================= כלי ציור ======================= */
  var canvas = $('scene');
  var c = canvas.getContext('2d');
  var W = 0, H = 0, SC = 3, isMobile = false;
  function R(x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

  var FONT = {
    A: '010101111101101', I: '111010010010111', N: '101111111111101', O: '111101101101111', R: '110101110101101'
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
    return 0.26 + 0.4 * peak(xr, 4.0, seed) + 0.2 * peak(xr, 9.0, seed * 1.7) + 0.08 * peak(xr, 21.0, seed * 2.3);
  }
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

    // הרי הערבה בשכבות. הגובה מגיב כמו עמודות אקולייזר: כל פס תדר מזיז קטע רכס משלו, בצעדים
    var BW = 5;
    LAYERS.forEach(function (L, li) {
      var base = mix(NIGHTC[li], DAYC[li], sky.light);
      var col = mix(base, WARMC[li], sky.warm * 0.55);
      var hi = mix(col, '#ffffff', 0.18), lo = mix(col, '#000000', 0.22);
      for (var xx = 0; xx < w; xx++) {
        var xr = xx / w, band = Math.floor(xx / BW), nb = Math.ceil(w / BW), idx;
        var br = (band + 0.5) / nb;
        if (L.map === 'sym') idx = Math.min(N - 1, Math.floor(Math.abs(br - 0.5) * 2 * (N * 0.8)));
        else if (L.map === 'rev') idx = Math.min(N - 1, Math.floor((1 - br) * (N - 1)));
        else idx = Math.min(N - 1, Math.floor(br * (N - 1)));
        var amp = spec[idx];
        var hh = Math.min(h * 0.8, h * L.scale * ridge(xr, L.seed) * (0.8 + amp * 0.34));
        hh = Math.floor(hh / 3) * 3;                    // צעדים של 3 פיקסלים, כמו קוביות
        var top = y + h - hh;
        R(x + xx, top, 1, hh, col);
        R(x + xx, top, 1, 1, hi);
        if (hh > 8) { R(x + xx, top + 6, 1, 1, lo); if (hh > 16) R(x + xx, top + 13, 1, 1, lo); if (hh > 26) R(x + xx, top + 21, 1, 1, lo); }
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
      var vu = spec[idx];
      var pos = Math.max(0.05, Math.min(0.95, PRESET[(i + seed) % 8] + (spec[idx] - 0.3) * 0.2));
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
      var lv = Math.max(1, Math.round(Math.min(1, spec[idx] * 1.15) * rows));
      for (var r = 0; r < lv; r++) {
        var rr = r / rows;
        var col = rr < 0.5 ? mix('#d9561a', '#ff9a3c', rr / 0.5) : mix('#ff9a3c', '#ff4d6d', (rr - 0.5) / 0.5);
        R(x + i * (bw + 1), y + h - (r + 1) * step, bw, 2, col);
      }
    }
  }
  function plant(px, py, s) {
    R(px - 4 * s, py - 6 * s, 8 * s, 6 * s, '#c1440e'); R(px - 4 * s, py - 6 * s, 8 * s, s, '#e0662a');
    var base = py - 6 * s;
    var leaves = [[-14, -16, '#2a9d8f'], [-9, -22, '#1f7a6f'], [-3, -25, '#2a9d8f'], [4, -24, '#1f7a6f'], [10, -20, '#2a9d8f'], [15, -13, '#1f7a6f']];
    leaves.forEach(function (L) {
      line(px, base, px + L[0] * s / 2, base + L[1] * s / 2, L[2]);
      line(px + 1, base, px + 1 + L[0] * s / 2, base + L[1] * s / 2, L[2]);
      R(px + L[0] * s / 2 - 1, base + L[1] * s / 2 - 1, 3, 3, L[2]);
    });
  }
  function prideFlag(px, py, s, t) {   // דגל גאווה קטן תקוע בצמח
    var base = py - 6 * s, top = base - 13 * s;
    R(px, top, 1, base - top - 4, '#d8c8a0');
    var cols = ['#e40303', '#ff8c00', '#ffed00', '#008026', '#004dff', '#750787'];
    for (var cx2 = 0; cx2 < 7; cx2++) {
      var wob = Math.round(Math.sin(t * 3.2 + cx2 * 0.7) * (cx2 / 7) * 1);
      for (var r = 0; r < 6; r++) R(px + 1 + cx2, top + r + wob, 1, 1, cols[r]);
    }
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
    var wx = Math.round(W * 0.22), ww = Math.round(W * 0.56), wy = Math.round(H * 0.17), wh = Math.round(H * 0.38);
    var deskTop = Math.round(H * 0.6), k = 3, cx = Math.round(W / 2);

    var wall = mix('#1a1d21', '#3a4249', sky.light * 0.6);
    R(0, 0, W, H, wall);
    R(0, deskTop - 8, W, 8, mix(wall, '#000000', 0.35));

    // חלון הזכוכית לחדר ההקלטה
    windowScene(wx, wy, ww, wh, t, sky);
    var fr = '#14161a';
    R(wx - 4, wy - 4, ww + 8, 4, fr); R(wx - 4, wy + wh, ww + 8, 4, fr); R(wx - 4, wy, 4, wh, fr); R(wx + ww, wy, 4, wh, fr);
    R(wx + ww / 2 - 1, wy, 3, wh, fr);
    R(wx - 4, wy - 4, ww + 8, 1, '#5a6068'); R(wx - 7, wy + wh + 4, ww + 14, 3, '#8a919b');
    c.globalAlpha = 0.07; R(wx + 4, wy, 10, wh, '#ffffff'); R(wx + 18, wy, 4, wh, '#ffffff'); c.globalAlpha = 1;

    onAirSign(cx, 5, t);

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

    // צד שמאל: קצף אקוסטי ותקליטים. צד ימין: קצף ומסך ספקטרום
    var xl0 = Math.round(W * 0.03), aw = wx - 12 - xl0;
    var recY = spTop - 22 - 8;
    var fhgt = Math.max(8, Math.floor((recY - 10 - (wy - 4)) / 8) * 8);
    foam(xl0, wy - 4, aw, fhgt, false);
    var RC = ['#ff8a1f', '#f4e3c1', '#2a9d8f'];
    var nrec = Math.max(2, Math.min(3, Math.floor(aw / 17)));
    for (var ri = 0; ri < nrec; ri++) record(xl0 + Math.round(aw * (ri + 0.5) / nrec) - 5, recY, 6, RC[ri % 3], t);
    var rx = wx + ww + 12, rw = W - rx - Math.round(W * 0.03);
    foam(rx, wy - 4, rw, fhgt, true);
    var dw = Math.floor(rw * 0.8), dh = 16;
    R(rx + Math.round((rw - dw) / 2) - 2, recY - 10, dw + 4, dh + 4, '#2a2e34');
    ledBars(rx + Math.round((rw - dw) / 2), recY - 8, dw, dh, t, 2);

    speaker(spL); speaker(spR);
    // צמחים על הרמקולים, דגל גאווה קטן בימני
    plant(spL + spW / 2, spTop, 1);
    plant(spR + spW / 2, spTop, 1); prideFlag(spR + spW / 2 + 3, spTop, 1, t);

    // כיסא ושדרן/ית
    R(cx - 19, deskTop - 20 * k + 4, 38, 20 * k, '#000');
    R(cx - 18, deskTop - 20 * k + 5, 36, 20 * k - 1, '#2d3138');
    R(cx - 12, deskTop - 20 * k - 2, 24, 7, '#000'); R(cx - 11, deskTop - 20 * k - 1, 22, 6, '#3d424b');
    Av.draw(c, currentHostCfg(), cx - 8 * k, deskTop - 19 * k, k, true, t);

    // שולחן הקונסולה, מגיע עד תחתית המסך
    R(0, deskTop, W, H - deskTop, '#343940'); R(0, deskTop, W, 2, '#6a717b'); R(0, deskTop + 12, W, 1, '#23262b');
    R(0, deskTop + 13, W, 2, '#ff8a1f');

    // פטפון
    var tx = spR - 44, ty = deskTop - 2;
    R(tx - 1, ty - 1, 34, 6, '#000'); R(tx, ty, 32, 5, '#6d747f'); R(tx, ty, 32, 1, '#9aa3ad');
    disc(tx + 12, ty - 1, 7, '#ff8a1f', t * 2.4);

    // מיקסרים
    var botPad = Math.ceil(104 / SC);
    var mw = Math.round(Math.min(W * 0.2, 128)), my = deskTop + 14, mh = Math.max(24, Math.min(40, H - botPad - my));
    mixer(cx - 26 - mw, my, mw, mh, 6, 0, t, false);
    mixer(cx + 26, my, mw, mh, 4, 3, t, false);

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
    var topPad = 22, botPad = Math.ceil(104 / SC);
    onAirSign(Math.round(W / 2), 5, t);
    var wx = 4, ww = W - 8, wy = topPad + 6, wh = Math.round(H * 0.25);
    windowScene(wx, wy, ww, wh, t, sky);
    var fr = '#14161a';
    R(wx - 3, wy - 3, ww + 6, 3, fr); R(wx - 3, wy + wh, ww + 6, 3, fr); R(wx - 3, wy, 3, wh, fr); R(wx + ww, wy, 3, wh, fr);
    R(wx + ww / 2 - 1, wy, 2, wh, fr);
    R(wx - 4, wy + wh + 3, ww + 8, 3, '#8a919b');

    var k = Math.max(2, Math.min(4, Math.floor(W / 36)));
    var deskTop = wy + wh + 12 + 22 * k - 6 * k;
    deskTop = Math.min(deskTop, H - botPad - 54);
    var cx = Math.round(W / 2);
    // קצף אקוסטי משני צידי השדרן/ית
    var fy = wy + wh + 12, fh = deskTop - fy - 4, fw = cx - 9 * k - 8;
    if (fh > 12 && fw > 12) { foam(3, fy, fw - 3, fh, false); foam(W - fw, fy, fw - 3, fh, true); }
    // צמחים משני צידי השולחן, דגל גאווה בימני
    plant(12, deskTop + 2, 2); plant(W - 12, deskTop + 2, 2); prideFlag(W - 12 + 2, deskTop + 2, 2, t);
    // כיסא + שדרן/ית
    R(cx - 9 * k, deskTop - 14 * k, 18 * k, 14 * k + 4, '#000');
    R(cx - 9 * k + 1, deskTop - 14 * k + 1, 18 * k - 2, 14 * k + 3, '#2d3138');
    Av.draw(c, currentHostCfg(), cx - 8 * k, deskTop - 19 * k, k, true, t);
    // מיקרופון
    R(cx + 9 * k, deskTop - 10, 2, 12, '#222');
    R(cx + 8 * k - 1, deskTop - 14, 6, 8, '#000'); R(cx + 8 * k, deskTop - 13, 4, 6, '#9aa3ad');
    // שולחן + מיקסר
    R(0, deskTop, W, H - deskTop, '#343940');
    R(0, deskTop, W, 10, '#454b54'); R(0, deskTop, W, 2, '#6a717b'); R(0, deskTop + 10, W, 1, '#ff8a1f');
    var my = deskTop + 6, mh = Math.max(34, H - my - botPad);
    mixer(4, my, W - 8, mh, 5, 0, t, true);
  }

  /* ======================= גודל ולולאת הציור ======================= */
  var stage = $('stage'), lastSW = 0, lastSH = 0;
  function fitCanvas() {
    var sw = stage.clientWidth, sh = stage.clientHeight;
    if (sh < 200) return false;   // במצב רצועה לא מציירים את הסצנה
    isMobile = sw < 760 || sh > sw * 1.05;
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
      var bd = document.createElement('canvas'); bd.className = 'badge'; bd.width = 24; bd.height = 30; bd.title = hh.name;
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
    var p = document.createElement('button'); p.type = 'button'; p.className = 'btn small primary'; p.textContent = '▶ נגן';
    p.addEventListener('click', function () { playEpisode(row); });
    var a = document.createElement('a'); a.className = 'btn small'; a.textContent = '↗ מקור'; a.href = row.source; a.target = '_blank'; a.rel = 'noopener';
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
    if (push) history.pushState({ lib: 1 }, '', '#archive');
  }
  function closeLib(push) {
    document.body.classList.remove('lib');
    $('library').hidden = true;
    $('toTop').hidden = true;
    window.scrollTo(0, 0);
    if (push && location.hash === '#archive') history.pushState({}, '', location.pathname + location.search);
  }
  $('libBtn').addEventListener('click', function () { openLib(true); });
  $('studioBtn').addEventListener('click', function () { closeLib(true); });
  window.addEventListener('popstate', function () { if (location.hash === '#archive') openLib(false); else closeLib(false); });
  window.addEventListener('scroll', function () { $('toTop').hidden = !document.body.classList.contains('lib') || window.scrollY < 240; }, { passive: true });
  $('toTop').addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  if (location.hash === '#archive') openLib(false);
  refreshText();
})();
