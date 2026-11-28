(function () {
  'use strict';

  // כתובת השידור החי — כאן משנים אם הכתובת מתחלפת
  var STREAM_URL = 'https://bguradio.co/listen/bguradio/radio.mp3';

  var audio = document.getElementById('audio');
  var player = document.getElementById('player');
  var playBtn = document.getElementById('playBtn');
  var muteBtn = document.getElementById('muteBtn');
  var volume = document.getElementById('volume');
  var statusEl = document.getElementById('status');
  var livePill = document.getElementById('livePill');
  document.getElementById('year').textContent = new Date().getFullYear();

  var wantPlaying = false;

  function setStatus(text, isError) {
    statusEl.textContent = text;
    player.classList.toggle('error', !!isError);
  }

  function setState(state) {
    player.classList.toggle('loading', state === 'loading');
    player.classList.toggle('playing', state === 'playing');
    playBtn.setAttribute('aria-label', state === 'playing' ? 'השהה' : 'נגן');
    livePill.style.opacity = state === 'playing' ? '1' : '.75';
  }

  // בכל הפעלה טוענים את הזרם מחדש כדי להיות בשידור החי ולא בחלק שנשמר בבאפר
  function start() {
    wantPlaying = true;
    setState('loading');
    setStatus('מתחבר לשידור…');
    audio.src = STREAM_URL + (STREAM_URL.indexOf('?') > -1 ? '&' : '?') + 't=' + Date.now();
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function (err) {
        if (err && err.name === 'AbortError') return;
        wantPlaying = false;
        setState('idle');
        setStatus('לא הצלחנו להתחיל את השידור. נסו שוב.', true);
      });
    }
  }

  function stop() {
    wantPlaying = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setState('idle');
    setStatus('מושהה — לחצו כדי להאזין');
  }

  playBtn.addEventListener('click', function () {
    if (wantPlaying) stop(); else start();
  });

  audio.addEventListener('playing', function () {
    setState('playing');
    setStatus('משדרים עכשיו · BGU Radio');
    updateMediaSession();
  });
  audio.addEventListener('waiting', function () {
    if (wantPlaying) { setState('loading'); setStatus('טוען…'); }
  });
  audio.addEventListener('stalled', function () {
    if (wantPlaying) setStatus('החיבור איטי, ממתינים…');
  });
  audio.addEventListener('error', function () {
    if (!wantPlaying) return;
    wantPlaying = false;
    setState('idle');
    setStatus('אירעה שגיאה בחיבור לשידור. לחצו שוב להפעלה.', true);
  });

  // עוצמה והשתקה
  function paintVolume() {
    var v = Number(volume.value);
    volume.style.setProperty('--rest', (100 - v) + '%');
    player.classList.toggle('muted', audio.muted || v === 0);
  }
  volume.addEventListener('input', function () {
    audio.volume = volume.value / 100;
    if (audio.muted && volume.value > 0) audio.muted = false;
    paintVolume();
  });
  muteBtn.addEventListener('click', function () {
    audio.muted = !audio.muted;
    muteBtn.setAttribute('aria-label', audio.muted ? 'בטל השתקה' : 'השתק');
    paintVolume();
  });
  audio.volume = volume.value / 100;
  paintVolume();

  // שליטה ממסך הנעילה / מקשי מדיה
  function updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'שידור חי',
      artist: 'BGU Radio',
      album: 'רדיו אוניברסיטת בן-גוריון'
    });
    navigator.mediaSession.setActionHandler('play', start);
    navigator.mediaSession.setActionHandler('pause', stop);
    navigator.mediaSession.setActionHandler('stop', stop);
  }

  // מקש רווח מפעיל/משהה כשלא נמצאים בשדה קלט
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space') return;
    var t = e.target.tagName;
    if (t === 'INPUT' || t === 'BUTTON' || t === 'A') return;
    e.preventDefault();
    playBtn.click();
  });
})();
