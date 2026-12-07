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
  var hosts = {};              // hosts.json: שם שדרן/ית -> עיצוב דמות
  var songText = '', streamerName = '', isLiveHost = false, listenerCount = null;

  fetch('data/station.json').then(function (r) { return r.json(); }).then(function (s) {
    if (s.liveStreamUrl) station.liveStreamUrl = s.liveStreamUrl;
    if (s.nowPlayingUrl) station.nowPlayingUrl = s.nowPlayingUrl;
  }).catch(function () {}).then(function () { probeCors(); poll(); });

  fetch('hosts.json').then(function (r) { return r.json(); }).then(function (h) { hosts = h || {}; }).catch(function () {});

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
  function currentHostCfg() {
    if (Q.get('preview')) {
      try { var mine = JSON.parse(localStorage.getItem('bgu_host_avatar') || 'null'); if (mine) return Av.normalize(mine); } catch (e) {}
    }
    var key = (streamerName || '').trim().toLowerCase();
    if (key) {
      for (var n in hosts) { if (n.trim().toLowerCase() === key) return Av.normalize(hosts[n]); }
    }
    return Av.DEFAULT;   // עד שמזהים מי משדר, יושב שם בן־גוריון
  }
  function currentHostName() {
    if (isLiveHost && streamerName) return streamerName;
    return Av.DEFAULT.name;
  }

  /* ======================= טקסטים וכפתורי נגן ======================= */
  var mode = 'live';           // 'live' | 'episode'
  var playing = false;
  var epInfo = null;
  var statusMsg = '';

  function refreshText() {
    var text;
    if (statusMsg) text = statusMsg;
    else if (mode === 'episode' && epInfo) text = (playing ? '▶ ' : '⏸ ') + epInfo.title;
    else if (playing) text = songText ? ('מתנגן: ' + songText) : 'משדרים עכשיו · רדיו בן־גוריון';
    else text = songText ? ('עכשיו בשידור: ' + songText) : 'רדיו בן־גוריון · באר שבע · לחצו להאזנה';
    $('np').textContent = text;
    $('npMini').textContent = text;
    $('hostTag').textContent = '🎙️ באולפן: ' + currentHostName();
    $('listeners').textContent = '👂 ' + (listenerCount == null ? '—' : listenerCount) + ' מאזינים';
    var icon = playing ? '⏸' : '▶';
    $('play').textContent = icon;
    $('playMini').textContent = icon;
    var label = playing ? 'השהיה' : 'הפעלה';
    $('play').setAttribute('aria-label', label);
    $('playMini').setAttribute('aria-label', label);
    var backVisible = mode === 'episode';
    $('liveBack').hidden = !backVisible;
    $('liveBackMini').hidden = !backVisible;
    $('onAir').classList.toggle('on', (mode === 'live' && playing) || isLiveHost);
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
  $('playMini').addEventListener('click', togglePlay);
  function backToLive() { stopEpisode(true); playLive(); }
  $('liveBack').addEventListener('click', backToLive);
  $('liveBackMini').addEventListener('click', backToLive);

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
  var DAYC = ['#d49a64', '#b97a4a', '#8f5733'];
  var NIGHTC = ['#26324d', '#1b2540', '#10172b'];
  var WARMC = ['#e0826a', '#b85c58', '#7a3a4a'];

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
      if (playing) {
        var pulse = 0.55 + 0.45 * Math.sin(t * 3.1);
        for (var j = 0; j < N; j++) {
          var f = (Math.sin(t * 1.7 + j * 0.55) + Math.sin(t * 2.9 + j * 1.3) + 2) / 4;
          var falloff = 1 - (j / N) * 0.5;
          target[j] = Math.max(0, f * pulse * falloff * 0.95);
        }
      } else {
        for (var q = 0; q < N; q++) target[q] = 0.04 + 0.03 * Math.sin(t * 0.8 + q * 0.4);
      }
    }
    var b = 0, m = 0, h = 0;
    for (var s = 0; s < N; s++) {
      spec[s] = Math.max(target[s], spec[s] * 0.86);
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
  function ridge(xr, seed, mesa) {
    var v = 0.5 + 0.22 * Math.sin(xr * 5.1 + seed) + 0.12 * Math.sin(xr * 11.7 + seed * 2.1) + 0.06 * Math.sin(xr * 23 + seed * 3.3);
    return Math.min(v, mesa);
  }
  var LAYERS = [
    { scale: 0.52, mesa: 0.64, seed: 1.2, react: 0.16, map: 'rev' },
    { scale: 0.42, mesa: 0.60, seed: 3.5, react: 0.24, map: 'lin' },
    { scale: 0.30, mesa: 0.57, seed: 5.8, react: 0.34, map: 'sym' }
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

    // הרי הערבה = הוויזואלייזר
    LAYERS.forEach(function (L, li) {
      var base = mix(NIGHTC[li], DAYC[li], sky.light);
      var col = mix(base, WARMC[li], sky.warm * 0.55);
      var hi = mix(col, '#ffffff', 0.18), lo = mix(col, '#000000', 0.22);
      for (var xx = 0; xx < w; xx++) {
        var xr = xx / w, idx;
        if (L.map === 'sym') idx = Math.min(N - 1, Math.floor(Math.abs(xr - 0.5) * 2 * (N * 0.8)));
        else if (L.map === 'rev') idx = Math.min(N - 1, Math.floor((1 - xr) * (N - 1)));
        else idx = Math.min(N - 1, Math.floor(xr * (N - 1)));
        var amp = spec[idx];
        var hh = Math.floor(h * (L.scale * ridge(xr, L.seed, L.mesa) + amp * L.react));
        var top = y + h - hh;
        R(x + xx, top, 1, hh, col);
        R(x + xx, top, 1, 1, hi);
        // שכבות סלע
        if (hh > 8) { R(x + xx, top + 6, 1, 1, lo); if (hh > 16) R(x + xx, top + 13, 1, 1, lo); if (hh > 26) R(x + xx, top + 21, 1, 1, lo); }
      }
    });
    c.restore();
  }

  /* ======================= מיקסר ======================= */
  var PRESET = [0.7, 0.5, 0.8, 0.4, 0.6, 0.75, 0.55, 0.65];
  function mixer(x, y, w, h, ch, seed, t, crossfader) {
    R(x - 1, y - 1, w + 2, h + 2, '#000');
    R(x, y, w, h, '#2b2d42'); R(x, y, w, 1, '#4a4e75'); R(x, y + h - 1, w, 1, '#1a1b2b');
    var pad = h >= 40 ? 3 : 2, cw = (w - pad * 2) / ch;
    var kr = h >= 60 ? 3 : (h >= 34 ? 2 : 1);
    var ks = cw >= 14 ? 4 : 3;
    var bottomReserve = crossfader ? 9 : 1;
    for (var i = 0; i < ch; i++) {
      var cx0 = Math.round(x + pad + i * cw);
      var idx = Math.min(N - 1, Math.floor((i + 0.5) / ch * N * 0.7));
      var vu = playing ? spec[idx] : 0.04;
      var pos = PRESET[(i + seed) % 8] + (playing ? (spec[idx] - 0.3) * 0.2 : 0);
      pos = Math.max(0.05, Math.min(0.95, pos));
      // כפתורים
      for (var j = 0; j < kr; j++) {
        var kx = cx0 + Math.floor((cw - ks) / 2) - 1, ky = y + pad + j * (ks + 2);
        R(kx, ky, ks, ks, '#adb5bd'); R(kx, ky, ks, 1, '#e9ecef');
        var ang = (PRESET[(i + j + seed) % 8] * 4.4) - 2.2;
        R(kx + Math.round((ks - 1) / 2 + Math.sin(ang) * 1), ky + Math.round((ks - 1) / 2 - Math.cos(ang) * 1), 1, 1, '#1d1e2c');
      }
      // פייידר + LED
      var fy0 = y + pad + kr * (ks + 2) + 1, fy1 = y + h - pad - bottomReserve;
      var len = Math.max(6, fy1 - fy0);
      var fx = cx0 + Math.floor(cw / 2) - 1;
      R(fx, fy0, 2, len, '#0d0912');
      var capY = fy1 - 3 - pos * (len - 3);
      R(fx - 2, capY, 6, 3, '#e9ecef'); R(fx - 2, capY + 1, 6, 1, '#b0b5bd');
      var nseg = Math.max(3, Math.floor(len / 2)), lit = Math.round(vu * nseg);
      var lx = cx0 + Math.min(Math.floor(cw) - 2, Math.floor(cw / 2) + 3);
      for (var sgm = 0; sgm < nseg; sgm++) {
        var on = sgm < lit, ratio = sgm / nseg;
        var lc = on ? (ratio > 0.8 ? '#e63946' : (ratio > 0.55 ? '#f1c40f' : '#2ecc71')) : '#1a1b2b';
        R(lx, fy1 - 1 - sgm * 2, 1, 1, lc);
      }
    }
    if (crossfader) {
      var cy = y + h - 6;
      R(x + pad + 2, cy, w - pad * 2 - 4, 2, '#0d0912');
      var cp = 0.5 + (playing ? Math.sin(t * 0.6) * 0.3 : 0);
      R(x + pad + 2 + cp * (w - pad * 2 - 12), cy - 2, 8, 6, '#e9ecef');
    }
  }

  /* ======================= סצנת מחשב ======================= */
  var boardRect = null;
  function drawDesktop(t, sky) {
    var wx = Math.round(W * 0.2), ww = Math.round(W * 0.6), wy = Math.round(H * 0.13), wh = Math.round(H * 0.42);
    var deskTop = Math.round(H * 0.62);
    var k = H >= 330 ? 3 : 2;
    var cx = Math.round(W / 2);

    // קיר
    var wall = mix('#1b1426', '#3a2c4c', sky.light * 0.85);
    R(0, 0, W, H, wall);
    var stripe = mix(wall, '#000000', 0.12);
    for (var xs = 0; xs < W; xs += 14) R(xs, 0, 1, deskTop, stripe);
    R(0, deskTop - 10, W, 10, mix(wall, '#000000', 0.25));

    // חלון
    windowScene(wx, wy, ww, wh, t, sky);
    var fr = '#140e1a';
    R(wx - 4, wy - 4, ww + 8, 4, fr); R(wx - 4, wy + wh, ww + 8, 4, fr); R(wx - 4, wy, 4, wh, fr); R(wx + ww, wy, 4, wh, fr);
    R(wx + ww / 2 - 1, wy, 3, wh, fr); R(wx, wy + Math.round(wh * 0.62), ww, 2, fr);
    R(wx - 7, wy + wh + 4, ww + 14, 4, '#8c5832'); R(wx - 7, wy + wh + 4, ww + 14, 1, '#b07a45');

    // שלט ON AIR
    var lit = (mode === 'live' && playing) || isLiveHost;
    var sx = cx - 18, sy = wy - 18;
    R(sx - 1, sy - 1, 38, 13, '#000');
    R(sx, sy, 36, 11, lit ? '#e63946' : '#4a1a1a');
    if (lit) { c.globalAlpha = 0.22; R(sx - 5, sy - 5, 46, 21, '#ff5a5a'); c.globalAlpha = 1; }
    text('ON AIR', sx + 6, sy + 3, lit ? '#fff' : '#7a3a3a', 1);

    // קיר תקליטים (שמאל)
    var xl0 = Math.round(W * 0.035), aw = wx - 10 - xl0;
    var dr = Math.round(Math.min(14, aw / 4));
    var rot = t * (playing ? 2.4 : 0.35);
    R(xl0 - 2, wy + wh * 0.3 + dr + 1, aw + 4, 3, '#5c3a21');
    disc(Math.round(xl0 + aw * 0.3), Math.round(wy + wh * 0.14), dr, '#ffd166', rot);
    disc(Math.round(xl0 + aw * 0.72), Math.round(wy + wh * 0.40), dr, '#ef476f', -rot);
    disc(Math.round(xl0 + aw * 0.3), Math.round(wy + wh * 0.66), dr, '#06d6a0', rot * 0.7);
    

    // לוח מודעות (ימין)
    var bx = wx + ww + 12, bw = W - bx - Math.round(W * 0.035), by = wy, bh = Math.round(wh * 0.92);
    if (bw > 24) {
      boardRect = { x: bx, y: by, w: bw, h: bh };
      R(bx - 3, by - 3, bw + 6, bh + 6, '#3d2514'); R(bx - 2, by - 2, bw + 4, bh + 4, '#5c3a21');
      R(bx, by, bw, bh, '#b07a45');
      for (var dd = 0; dd < 40; dd++) R(bx + (dd * 37) % bw, by + (dd * 23) % bh, 1, 1, '#9a6a3a');
      var cols = ['#ffd166', '#ef476f', '#06d6a0', '#8ecae6', '#f4a261', '#cdb4db'];
      var nw = Math.floor((bw - 9) / 2), nh = Math.floor((bh - 16) / 3);
      for (var n = 0; n < 6; n++) {
        var nx = bx + 3 + (n % 2) * (nw + 3), ny = by + 5 + Math.floor(n / 2) * (nh + 3);
        R(nx + 1, ny + 1, nw, nh, 'rgba(0,0,0,.35)');
        R(nx, ny, nw, nh, cols[n]);
        for (var ln = 0; ln < Math.floor((nh - 6) / 3); ln++) R(nx + 2, ny + 4 + ln * 3, nw - 4 - (ln % 2) * 3, 1, 'rgba(0,0,0,.4)');
        R(nx + Math.floor(nw / 2) - 1, ny - 1, 2, 2, '#e63946');
      }
    } else boardRect = null;

    // רמקולים על השולחן
    function speaker(sxp) {
      var sw = 22, sh = 30, sy2 = deskTop - sh + 6;
      R(sxp - 1, sy2 - 1, sw + 2, sh + 2, '#000'); R(sxp, sy2, sw, sh, '#16161f');
      R(sxp + sw / 2 - 2, sy2 + 5, 4, 4, '#2a2a38');
      var rr = Math.round(5 + bass * 3);
      for (var dy = -rr; dy <= rr; dy++) for (var dx = -rr; dx <= rr; dx++) {
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d <= rr) R(sxp + sw / 2 + dx, sy2 + 19 + dy, 1, 1, d < rr * 0.35 ? '#555566' : (Math.floor(d) % 2 ? '#2a2a38' : '#1f1f2a'));
      }
    }
    var spL = Math.round(W * 0.07), spR = W - Math.round(W * 0.07) - 22;
    speaker(spL); speaker(spR);

    // כיסא
    R(cx - 19, deskTop - 20 * k + 4, 38, 20 * k, '#000');
    R(cx - 18, deskTop - 20 * k + 5, 36, 20 * k - 1, '#1f2033');
    R(cx - 12, deskTop - 20 * k - 2, 24, 7, '#000'); R(cx - 11, deskTop - 20 * k - 1, 22, 6, '#2b2d42');

    // שדרן/ית
    Av.draw(c, currentHostCfg(), cx - 8 * k, deskTop - 19 * k, k, playing && mode === 'live', t);

    // שולחן
    R(0, deskTop, W, 26, '#8c5832'); R(0, deskTop, W, 2, '#b07a45'); R(0, deskTop + 13, W, 1, '#7b4c2a');
    R(0, deskTop + 26, W, H - deskTop - 26, '#5c3a21'); R(0, deskTop + 26, W, 2, '#3d2514');
    for (var xp = 30; xp < W; xp += 56) R(xp, deskTop + 28, 1, H - deskTop - 28, '#4a2e1a');

    // מיקסרים
    var mw = Math.round(Math.min(W * 0.2, 128)), my = deskTop + 3, mh = 21;
    mixer(cx - 26 - mw, my, mw, mh, 6, 0, t, false);
    mixer(cx + 26, my, mw, mh, 4, 3, t, false);

    // מיקרופון על זרוע
    R(cx + 21, deskTop + 8, 8, 3, '#111');
    R(cx + 24, deskTop - 18, 2, 27, '#222');
    line(cx + 25, deskTop - 18, cx + 17, deskTop - 26, '#222'); line(cx + 26, deskTop - 18, cx + 18, deskTop - 26, '#111');
    R(cx + 12, deskTop - 34, 7, 10, '#000'); R(cx + 13, deskTop - 33, 5, 8, '#6c757d'); R(cx + 13, deskTop - 33, 5, 2, '#adb5bd');

    // קקטוס וספל
    R(spL + 28, deskTop - 4, 9, 7, '#c1440e'); R(spL + 30, deskTop - 14, 5, 11, '#2a9d8f'); R(spL + 27, deskTop - 10, 3, 2, '#2a9d8f'); R(spL + 36, deskTop - 8, 3, 2, '#2a9d8f');
    R(spR - 22, deskTop + 2, 7, 7, '#e9ecef'); R(spR - 15, deskTop + 4, 2, 3, '#e9ecef'); R(spR - 21, deskTop + 3, 5, 2, '#6f4e37');
  }

  /* ======================= סצנת טלפון: חלון + מיקסר בלבד ======================= */
  function drawMobile(t, sky) {
    boardRect = null;
    var wall = mix('#1b1426', '#3a2c4c', sky.light * 0.85);
    R(0, 0, W, H, wall);
    var topPad = Math.ceil(60 / SC), botPad = Math.ceil(104 / SC);
    var wx = 4, ww = W - 8, wy = topPad, wh = Math.round(H * 0.3);
    windowScene(wx, wy, ww, wh, t, sky);
    var fr = '#140e1a';
    R(wx - 3, wy - 3, ww + 6, 3, fr); R(wx - 3, wy + wh, ww + 6, 3, fr); R(wx - 3, wy, 3, wh, fr); R(wx + ww, wy, 3, wh, fr);
    R(wx - 4, wy + wh + 3, ww + 8, 3, '#8c5832');
    var my = wy + wh + 14, mh = H - my - botPad;
    mixer(4, my, W - 8, Math.max(40, mh), 5, 0, t, true);
  }

  /* ======================= מיני-ויזואלייזר ברצועה ======================= */
  var mini = $('mini'), mc = mini.getContext('2d');
  function drawMini(sky) {
    var w = mini.width, h = mini.height;
    var g = mc.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, sky.top); g.addColorStop(1, sky.bot);
    mc.fillStyle = g; mc.fillRect(0, 0, w, h);
    var col = mix(mix(NIGHTC[1], DAYC[1], sky.light), WARMC[1], sky.warm * 0.55);
    mc.fillStyle = col;
    for (var x = 0; x < w; x++) {
      var idx = Math.min(N - 1, Math.floor(Math.abs(x / w - 0.5) * 2 * N * 0.8));
      var hh = Math.floor(h * (0.35 * ridge(x / w, 3.5, 0.6) * 1.2 + spec[idx] * 0.55));
      mc.fillRect(x, h - hh, 1, hh);
    }
  }

  /* ======================= גודל ולולאת הציור ======================= */
  var stage = $('stage'), lastSW = 0, lastSH = 0;
  function fitCanvas() {
    var sw = stage.clientWidth, sh = stage.clientHeight;
    if (sh < 200) return false;   // במצב רצועה לא מציירים את הסצנה
    isMobile = sw < 760 || sh > sw * 1.05;
    SC = isMobile ? Math.max(2, Math.round(sw / 125)) : Math.max(2, Math.round(sh / 200));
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
    if (document.body.classList.contains('lib')) { drawMini(sky); return; }
    if (!fitCanvas()) return;
    c.imageSmoothingEnabled = false;
    if (isMobile) drawMobile(t, sky); else drawDesktop(t, sky);
  }
  requestAnimationFrame(frame);

  /* ======================= לוח מודעות ======================= */
  var boardLoaded = false;
  function openBoard() {
    if (!boardLoaded) {
      boardLoaded = true;
      fetch('board.json').then(function (r) { return r.json(); }).then(function (notes) {
        var list = $('boardList'); list.textContent = '';
        notes.forEach(function (n, i) {
          var d = document.createElement('div'); d.className = 'note'; d.style.background = n.color || ['#ffd166', '#ef476f', '#06d6a0', '#8ecae6', '#f4a261', '#cdb4db'][i % 6];
          var b = document.createElement('b'); b.textContent = n.title || '';
          var p = document.createElement('p'); p.textContent = n.text || '';
          d.appendChild(b); d.appendChild(p);
          if (n.link) { var a = document.createElement('a'); a.href = n.link; a.textContent = n.linkText || n.link; a.target = '_blank'; a.rel = 'noopener'; d.appendChild(a); }
          list.appendChild(d);
        });
      }).catch(function () { $('boardList').textContent = 'לא ניתן לטעון את לוח המודעות כרגע.'; });
    }
    $('boardModal').hidden = false;
  }
  $('boardBtn').addEventListener('click', openBoard);
  $('boardClose').addEventListener('click', function () { $('boardModal').hidden = true; });
  $('boardModal').addEventListener('click', function (e) { if (e.target === this) this.hidden = true; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('boardModal').hidden = true; });
  canvas.addEventListener('click', function (e) {
    if (!boardRect || isMobile) return;
    var r = canvas.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
    if (x >= boardRect.x && x <= boardRect.x + boardRect.w && y >= boardRect.y && y <= boardRect.y + boardRect.h) openBoard();
  });
  canvas.addEventListener('mousemove', function (e) {
    if (!boardRect || isMobile) { canvas.style.cursor = ''; return; }
    var r = canvas.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
    canvas.style.cursor = (x >= boardRect.x && x <= boardRect.x + boardRect.w && y >= boardRect.y && y <= boardRect.y + boardRect.h) ? 'pointer' : '';
  });

  /* ======================= תוכניות קודמות ======================= */
  var lib = [], filtered = [], shown = 0, PAGE = 48, libLoaded = false;

  function fmtDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
    return m ? (m[3] + '.' + m[2] + '.' + m[1]) : '';
  }
  function loadLibrary() {
    if (libLoaded) return; libLoaded = true;
    fetch('data/library.json').then(function (r) { return r.json(); }).then(function (rows) {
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
