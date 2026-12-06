/* px.js — ドット絵の共通部品 (探索画面・戦闘画面の両方が使う)。
   画像ファイルを持たず、すべてコードから描く。表示側は CSS の image-rendering: pixelated で拡大する。
   公開:
     G.PX.PAL                         共通パレット (16bit 機風の限られた色)
     G.PX.sprite(rows, pal, o)        文字列のドット絵 → canvas。o.flip=true で左右反転
     G.PX.text(str, o)                日本語も含む文字列をドット文字にした canvas (しきい値で2値化。キャッシュあり)
                                      o: {size:12, color:'#fff', shadow:'#000'|null, outline:null|'#000', bold:false}
     G.PX.enemySprite(id, size)       敵の立ち絵 (icons.js の SVG) を size×size のドット絵に落とした canvas。
                                      読み込みは非同期: 最初は空の canvas を返し、描けたら G.PX.onReady の関数を呼ぶ
     G.PX.onReady(fn)                 非同期のドット絵ができたときに呼ばれる関数を登録
     G.PX.scaled(canvas, scale)       canvas を整数倍で表示する <canvas> 要素 (CSS 拡大・ぼかし無し) */
(function (G) {
  'use strict';
  const PX = G.PX = {};

  // 16bit 機風: 彩度は高すぎず、影色は青寄り、ハイライトは黄寄り
  PX.PAL = {
    ink: '#0d0b1a', night: '#1a1730', deep: '#262245', slate: '#3b3a63', steel: '#5a5f8c', mist: '#8d93b8', paper: '#e8e4d8', white: '#fffdf4',
    winTop: '#2a3a9c', winBot: '#141a5c', winEdge: '#f2efe6', winShade: '#0a0d33',
    gold: '#f2c14e', goldDk: '#a8712a', red: '#e8434f', redDk: '#8c1f33', heal: '#5fd68a', healDk: '#23804f',
    fire: '#ff7a3d', fireDk: '#b8341f', ice: '#6cd4ff', iceDk: '#2a6fb8', storm: '#ffd84a', stormDk: '#b88a1a', shadow: '#b77cff', shadowDk: '#5a2fa0', n: '#d8d4cc', nDk: '#7a7690'
  };

  // ---------------- 文字列ドット絵 ----------------
  PX.sprite = function (rows, pal, o) {
    o = o || {};
    const h = rows.length, w = rows[0].length;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][o.flip ? w - 1 - x : x], col = pal[ch];
      if (!col || ch === '.' || ch === ' ') continue;
      g.fillStyle = col; g.fillRect(x, y, 1, 1);
    }
    return cv;
  };

  // ---------------- ドット文字 ----------------
  const FONT = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Meiryo","Noto Sans JP",sans-serif';
  const textCache = new Map();
  function threshold(g, w, h, color, cut) {
    const img = g.getImageData(0, 0, w, h), d = img.data;
    const c = hexRgb(color);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] >= cut) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } else d[i + 3] = 0;
    }
    g.putImageData(img, 0, 0);
  }
  function hexRgb(h) {
    const s = h.replace('#', '');
    const n = parseInt(s.length === 3 ? s.split('').map(function (c) { return c + c; }).join('') : s, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  PX.text = function (str, o) {
    o = o || {};
    const size = o.size || 12, color = o.color || PX.PAL.white;
    const key = [str, size, color, o.shadow, o.outline, o.bold ? 1 : 0].join('|');
    if (textCache.has(key)) return textCache.get(key);
    const font = (o.bold ? 'bold ' : '') + size + 'px ' + FONT;
    const m = document.createElement('canvas').getContext('2d');
    m.font = font;
    const pad = o.outline ? 1 : 0, sh = o.shadow ? 1 : 0;
    const w = Math.max(1, Math.ceil(m.measureText(str).width)) + pad * 2 + sh, h = size + 3 + pad * 2 + sh;
    // 文字本体を2値化
    const body = document.createElement('canvas'); body.width = w; body.height = h;
    const bg = body.getContext('2d');
    bg.font = font; bg.textBaseline = 'top'; bg.fillStyle = '#000';
    bg.fillText(str, pad, pad + 1);
    threshold(bg, w, h, color, o.bold ? 96 : 110);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    const tint = function (col) {
      const t = document.createElement('canvas'); t.width = w; t.height = h;
      const tg = t.getContext('2d'); tg.drawImage(body, 0, 0);
      tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, w, h);
      return t;
    };
    if (o.outline) { const t = tint(o.outline); [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]].forEach(function (d) { g.drawImage(t, d[0], d[1]); }); }
    if (o.shadow) g.drawImage(tint(o.shadow), 1, 1);
    g.drawImage(body, 0, 0);
    textCache.set(key, cv);
    return cv;
  };

  // ---------------- 敵の立ち絵をドット化 ----------------
  const ready = [];
  PX.onReady = function (fn) { ready.push(fn); };
  function fireReady() { ready.forEach(function (fn) { try { fn(); } catch (e) { /* 描画側の失敗は無視 */ } }); }
  const spriteCache = new Map();
  let pending = 0, readyTimer = null;
  PX.enemySprite = function (id, size) {
    size = size || 48;
    const key = id + '@' + size;
    if (spriteCache.has(key)) return spriteCache.get(key);
    const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
    spriteCache.set(key, cv);
    if (!G.Icons || !G.Icons.enemy) return cv;
    const svg = G.Icons.enemy(id).cloneNode(true);
    svg.setAttribute('width', '120'); svg.setAttribute('height', '120');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    const img = new Image();
    pending++;
    img.onload = function () {
      pixelate(img, cv, size);
      pending--;
      clearTimeout(readyTimer);
      readyTimer = setTimeout(fireReady, pending ? 120 : 0);
    };
    img.onerror = function () { pending--; };
    img.src = src;
    return cv;
  };
  // 縮小 → 透明度を2値化 → 色を段階化 → 1px の暗い縁取り
  function pixelate(img, cv, size) {
    const inner = size - 2;
    const t = document.createElement('canvas'); t.width = size; t.height = size;
    const tg = t.getContext('2d');
    tg.imageSmoothingEnabled = true;
    tg.drawImage(img, 1, 1, inner, inner);
    const im = tg.getImageData(0, 0, size, size), d = im.data;
    const LV = 5, q = function (v) { return Math.round(Math.round(v / 255 * (LV - 1)) * 255 / (LV - 1)); };
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 120) { d[i + 3] = 0; continue; }
      d[i] = q(d[i]); d[i + 1] = q(d[i + 1]); d[i + 2] = q(d[i + 2]); d[i + 3] = 255;
    }
    const out = new Uint8ClampedArray(d);
    const ink = hexRgb(PX.PAL.ink);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (d[i + 3]) continue;
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (o) {
        const nx = x + o[0], ny = y + o[1];
        return nx >= 0 && ny >= 0 && nx < size && ny < size && d[(ny * size + nx) * 4 + 3];
      });
      if (n) { out[i] = ink[0]; out[i + 1] = ink[1]; out[i + 2] = ink[2]; out[i + 3] = 255; }
    }
    const g = cv.getContext('2d');
    g.putImageData(new ImageData(out, size, size), 0, 0);
  }

  PX.scaled = function (src, scale) {
    const cv = document.createElement('canvas');
    cv.width = src.width; cv.height = src.height;
    cv.getContext('2d').drawImage(src, 0, 0);
    cv.style.width = (src.width * scale) + 'px'; cv.style.height = (src.height * scale) + 'px';
    cv.style.imageRendering = 'pixelated';
    return cv;
  };
})(globalThis.G);
