/* BGU Radio — עמוד עיצוב שדרן/ית */
(function () {
  'use strict';
  var Av = window.BGUAvatar, O = Av.OPTIONS;
  var cfg;
  try { cfg = Av.normalize(JSON.parse(localStorage.getItem('bgu_host_avatar') || 'null') || Av.DEFAULT); } catch (e) { cfg = Av.normalize(Av.DEFAULT); }

  var cv = document.getElementById('hostCanvas'), c = cv.getContext('2d');
  cv.width = 24; cv.height = 30;
  var K = 1;

  function draw(ms) {
    requestAnimationFrame(draw);
    c.clearRect(0, 0, cv.width, cv.height);
    c.fillStyle = '#4ea8de'; c.fillRect(0, 0, 24, 18);
    c.fillStyle = '#cfe9ff'; c.fillRect(0, 12, 24, 6);
    c.fillStyle = '#b97a4a'; c.fillRect(0, 18, 24, 12);
    c.fillStyle = '#8f5733'; c.fillRect(0, 22, 24, 8);
    Av.draw(c, cfg, 4, 3, K, true, ms / 1000);
    c.fillStyle = '#8c5832'; c.fillRect(0, 24, 24, 6); c.fillStyle = '#b07a45'; c.fillRect(0, 24, 24, 1);
  }
  requestAnimationFrame(draw);

  var groups = document.getElementById('groups');
  function group(title, key, kind, items) {
    var box = document.createElement('div'); box.className = 'opt-group';
    var h = document.createElement('h3'); h.textContent = title; box.appendChild(h);
    var wrap = document.createElement('div'); wrap.className = kind === 'sw' ? 'swatches' : 'choices'; box.appendChild(wrap);
    items.forEach(function (it) {
      var val = Array.isArray(it) ? it[0] : it, label = Array.isArray(it) ? it[1] : it;
      var b = document.createElement('button'); b.type = 'button';
      if (kind === 'sw') { b.className = 'sw'; b.style.background = val; b.setAttribute('aria-label', label); }
      else { b.className = 'btn small choice'; b.textContent = label; }
      b.dataset.key = key; b.dataset.val = String(val);
      b.addEventListener('click', function () { cfg[key] = (val === true || val === false) ? val : val; sync(); });
      wrap.appendChild(b);
    });
    groups.appendChild(box);
  }
  group('צבע עור', 'skin', 'sw', O.skin);
  group('תסרוקת', 'hair', 'ch', O.hair);
  group('צבע שיער', 'hairColor', 'sw', O.hairColor);
  group('חולצה', 'shirtStyle', 'ch', O.shirtStyle);
  group('צבע חולצה', 'shirt', 'sw', O.shirt);
  group('משקפיים', 'glasses', 'ch', O.glasses);
  group('אוזניות', 'headphones', 'ch', [[true, 'עם אוזניות'], [false, 'בלי']]);
  group('צבע אוזניות', 'hp', 'sw', O.hp);

  var nameEl = document.getElementById('name'), prevName = document.getElementById('previewName');
  nameEl.value = cfg.name === Av.DEFAULT.name ? '' : cfg.name;
  nameEl.addEventListener('input', function () { cfg.name = nameEl.value.trim() || Av.DEFAULT.name; sync(true); });

  function sync(skipName) {
    document.querySelectorAll('[data-key]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(cfg[b.dataset.key]) === b.dataset.val ? 'true' : 'false');
    });
    prevName.textContent = cfg.name;
  }
  sync();

  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }
  document.getElementById('save').addEventListener('click', function () {
    try { localStorage.setItem('bgu_host_avatar', JSON.stringify(cfg)); toast('נשמר במכשיר הזה'); } catch (e) { toast('לא ניתן לשמור בדפדפן הזה'); }
  });
  document.getElementById('reset').addEventListener('click', function () { cfg = Av.normalize(Av.DEFAULT); nameEl.value = ''; sync(); });
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  document.getElementById('random').addEventListener('click', function () {
    cfg.skin = pick(O.skin); cfg.hair = pick(O.hair)[0]; cfg.hairColor = pick(O.hairColor); cfg.shirtStyle = pick(O.shirtStyle)[0];
    cfg.shirt = pick(O.shirt); cfg.glasses = pick(O.glasses)[0]; cfg.headphones = Math.random() > 0.2; cfg.hp = pick(O.hp); sync();
  });
  var showsEl = document.getElementById('shows');
  try { showsEl.value = localStorage.getItem('bgu_host_shows') || ''; } catch (e) {}
  showsEl.addEventListener('input', function () { try { localStorage.setItem('bgu_host_shows', showsEl.value); } catch (e) {} });

  // קוד להדבקה ב-hosts.json: { "hosts": { שם: דמות }, "shows": [ { name, hosts: [שם] } ] }
  function buildCode() {
    var name = nameEl.value.trim() || 'שם השדרן/ית';
    var copy = {}; Object.keys(Av.DEFAULT).forEach(function (k) { if (k !== 'name') copy[k] = cfg[k]; });
    var hostPart = '"hosts": { ' + JSON.stringify(name) + ': ' + JSON.stringify(copy) + ' }';
    var shows = showsEl.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var showPart = shows.length ? '\n"shows": [ ' + shows.map(function (s) { return '{ "name": ' + JSON.stringify(s) + ', "hosts": [' + JSON.stringify(name) + '] }'; }).join(', ') + ' ]' : '';
    return { name: name, text: hostPart + (showPart ? ',' + showPart : '') };
  }
  document.getElementById('copy').addEventListener('click', function () {
    var txt = buildCode().text;
    var done = function () { toast('הקוד הועתק. מדביקים בתוך hosts.json (hosts / shows)'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { window.prompt('העתיקו את הקוד:', txt); });
    else window.prompt('העתיקו את הקוד:', txt);
  });
  document.getElementById('send').addEventListener('click', function () {
    var b = buildCode();
    var body = 'שלום, אני רוצה להוסיף שדרן/ית לאתר.\n\nהקוד להדבקה ב-hosts.json:\n\n' + b.text + '\n';
    location.href = 'mailto:bguradio2017@gmail.com?subject=' + encodeURIComponent('שדרן/ית חדש/ה באתר: ' + b.name) + '&body=' + encodeURIComponent(body);
  });
})();
