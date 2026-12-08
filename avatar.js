/* BGU Radio — pixel host avatar (shared by the studio and the host page) */
(function () {
  'use strict';

  // ברירת מחדל: דוד בן-גוריון
  var DEFAULT = {
    name: 'דוד בן-גוריון',
    skin: '#ffdbb4',
    hair: 'bg',
    hairColor: '#f1faee',
    shirt: '#a39171',
    shirtStyle: 'shirt',
    glasses: 'none',
    headphones: true,
    hp: '#e63946'
  };

  var OPTIONS = {
    skin: ['#ffdbb4', '#f1c27d', '#c68642', '#8d5524', '#5c3a21'],
    hair: [
      ['bg', 'קרחת עם שיער בצדדים'],
      ['short', 'קצר'],
      ['long', 'ארוך'],
      ['bun', 'פוני'],
      ['curly', 'מתולתל'],
      ['cap', 'כובע']
    ],
    hairColor: ['#1d1e2c', '#4a2c1a', '#a0522d', '#e6b422', '#ff5e3a', '#f1faee', '#7b2cbf', '#2a9d8f'],
    shirtStyle: [['tee', 'חולצת טי'], ['shirt', 'חולצה עם כיסים'], ['hoodie', 'קפוצ׳ון']],
    shirt: ['#a39171', '#e63946', '#2a9d8f', '#3a86ff', '#ffbe0b', '#6d6875', '#1d1e2c', '#f1faee'],
    glasses: [['none', 'בלי'], ['round', 'עגולות'], ['sun', 'שמש']],
    hp: ['#e63946', '#3a86ff', '#2a9d8f', '#ffbe0b', '#f1faee', '#7b2cbf']
  };

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.max(0, Math.min(255, (n >> 16) + amt));
    var g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
    var b = Math.max(0, Math.min(255, (n & 255) + amt));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function normalize(cfg) {
    var o = {};
    for (var k in DEFAULT) o[k] = (cfg && cfg[k] !== undefined) ? cfg[k] : DEFAULT[k];
    return o;
  }

  // הדמות היא 16x22 "פיקסלי דמות". k = כמה פיקסלים אמיתיים לכל פיקסל דמות
  function drawHost(c, cfgIn, x, y, k, speaking, t) {
    var cfg = normalize(cfgIn);
    var bob = speaking && Math.sin(t * 3.6) > 0 ? 1 : 0;   // רוקד רק כשיש שמע: נדנוד קל וקצבי
    x = x + (speaking ? Math.round(Math.sin(t * 1.8)) * k : 0);
    var oy = y + bob * k;
    function P(a, b, w, h, col) {
      c.fillStyle = col;
      c.fillRect(Math.round(x + a * k), Math.round(oy + b * k), w * k, h * k);
    }
    var skin = cfg.skin, skinD = shade(skin, -28), hc = cfg.hairColor, sh = cfg.shirt, shD = shade(sh, -34);
    var ink = '#1d1e2c';

    // שיער ארוך נופל מאחורי הכתפיים
    if (cfg.hair === 'long') {
      P(2, 3, 2, 14, hc); P(12, 3, 2, 14, hc);
    }

    // גוף וחולצה
    P(7, 11, 2, 1, skinD);
    P(3, 12, 10, 10, sh);
    if (cfg.shirtStyle === 'shirt') {
      P(7, 12, 2, 2, skin); P(6, 12, 1, 2, shD); P(9, 12, 1, 2, shD);
      P(4, 15, 3, 3, shD); P(9, 15, 3, 3, shD);
      P(4, 15, 3, 1, shade(sh, 20)); P(9, 15, 3, 1, shade(sh, 20));
    } else if (cfg.shirtStyle === 'hoodie') {
      P(5, 12, 6, 1, shD); P(4, 13, 1, 3, shD); P(11, 13, 1, 3, shD);
      P(7, 14, 1, 4, shade(sh, 40)); P(9, 14, 1, 4, shade(sh, 40));
    } else {
      P(6, 12, 4, 1, skinD);
    }
    // זרועות
    var hand = speaking ? ((Math.floor(t * 3.6) % 2) ? 0 : 1) : 0;
    P(1, 13, 2, 7, sh); P(13, 13, 2, 7, sh);
    P(1, 20 - hand, 2, 2, skin); P(13, 20 + hand, 2, 2, skin);

    // ראש
    P(4, 2, 8, 9, skin);
    P(3, 6, 1, 2, skin); P(12, 6, 1, 2, skin);
    P(4, 10, 8, 1, skinD);

    // שיער
    switch (cfg.hair) {
      case 'bg':
        P(3, 2, 2, 3, hc); P(11, 2, 2, 3, hc);
        P(2, 3, 1, 2, hc); P(13, 3, 1, 2, hc);
        P(1, 5, 1, 5, hc); P(14, 5, 1, 5, hc);
        P(4, 1, 1, 1, hc); P(11, 1, 1, 1, hc);
        break;
      case 'short':
        P(4, 1, 8, 3, hc); P(3, 2, 1, 4, hc); P(12, 2, 1, 4, hc);
        break;
      case 'long':
        P(3, 1, 10, 3, hc); P(3, 2, 1, 6, hc); P(12, 2, 1, 6, hc);
        break;
      case 'bun':
        P(4, 1, 8, 4, hc); P(3, 3, 1, 3, hc); P(12, 3, 1, 3, hc); P(6, -1, 4, 2, hc);
        break;
      case 'curly':
        P(2, 0, 12, 4, hc); P(2, 3, 2, 6, hc); P(12, 3, 2, 6, hc); P(4, 4, 1, 1, hc); P(11, 4, 1, 1, hc);
        break;
      case 'cap':
        P(3, 1, 10, 3, hc); P(3, 4, 11, 1, shade(hc, -30)); P(3, 2, 10, 1, shade(hc, 25));
        break;
    }

    // גבות, עיניים, אף, פה
    var brow = (cfg.hair === 'bg') ? '#ffffff' : shade(hc, -10);
    P(5, 5, 3, 1, brow); P(9, 5, 3, 1, brow);
    P(6, 6, 1, 1, ink); P(10, 6, 1, 1, ink);
    P(8, 7, 1, 2, skinD);
    var open = speaking && (Math.sin(t * 2.3) + Math.sin(t * 3.7) > 0.9);
    P(7, 9, 3, open ? 2 : 1, '#8c3b4a');

    // משקפיים
    if (cfg.glasses === 'round') {
      c.fillStyle = '#111';
      P(5, 5, 3, 1, '#111'); P(5, 7, 3, 1, '#111'); P(5, 5, 1, 3, '#111'); P(7, 5, 1, 3, '#111');
      P(9, 5, 3, 1, '#111'); P(9, 7, 3, 1, '#111'); P(9, 5, 1, 3, '#111'); P(11, 5, 1, 3, '#111');
      P(8, 6, 1, 1, '#111');
    } else if (cfg.glasses === 'sun') {
      P(5, 5, 7, 2, '#111'); P(5, 5, 2, 1, '#445');
    }

    // אוזניות
    if (cfg.headphones) {
      var hpD = shade(cfg.hp, -50);
      P(3, 1, 10, 1, '#333533'); P(3, 2, 1, 3, '#333533'); P(12, 2, 1, 3, '#333533');
      P(2, 5, 2, 4, cfg.hp); P(12, 5, 2, 4, cfg.hp);
      P(2, 8, 2, 1, hpD); P(12, 8, 2, 1, hpD);
    }
  }

  window.BGUAvatar = {
    DEFAULT: DEFAULT,
    OPTIONS: OPTIONS,
    W: 16,
    H: 22,
    normalize: normalize,
    draw: drawHost
  };
})();
