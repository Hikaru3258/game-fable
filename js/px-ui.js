/* px-ui.js — 戦闘・画面側のドット絵部品 (画像ファイルなし。すべてコードで描く)。
   公開: G.PXUI
     word(str, o)        英数字のドット文字 (5×7 の自作フォント) を canvas に。ダメージ数字・WEAK!・BREAK! など
                         o: {scale:2, color, hi, lo, outline, shadow, bold}
     jp(str, o)          日本語のドット文字 (G.PX.text) を整数倍で表示する canvas。o: {size:16, scale:1, color, shadow, outline, bold}
     label(str, o)       jp の canvas + 読み上げ用テキストを持つ span (見出し・ボタン用)
     icon(kind, key, o)  icons.js の SVG アイコンを小さなドット絵に落とした canvas (非同期で描かれる)。o: {size:16, scale:1, color}
     enemy(id, size, s)  敵の立ち絵ドット絵 (G.PX.enemySprite) を表示用に複製した canvas。描けたら自動で描き直す
     hero(el, o)         主人公の戦闘用ドット絵 (属性で色違い)。o: {scale, silhouette:'#色'}
     pip(full, scale)    シールドの目盛り 1 個
     backdrop(act)       戦闘背景 (階ごと) の画像 URL
     tile(act)           戦闘以外の画面の背景タイルの画像 URL (act: 0..2 / 'title')
     EL                  属性の色 (ドット絵用) */
(function (G) {
  'use strict';
  const PX = G.PX, PAL = PX.PAL;
  const PXUI = G.PXUI = {};
  const INK = PAL.ink;
  PXUI.EL = { fire: PAL.fire, ice: PAL.ice, storm: PAL.storm, shadow: PAL.shadow, n: PAL.n };
  PXUI.EL_DK = { fire: PAL.fireDk, ice: PAL.iceDk, storm: PAL.stormDk, shadow: PAL.shadowDk, n: PAL.nDk };

  // ---------------- 共通 ----------------
  function canvas(w, hgt) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, hgt); return c; }
  /** 元の canvas を表示用に複製して、整数倍の CSS サイズを付ける */
  function show(src, scale, key, cls) {
    const c = canvas(src.width, src.height);
    c.getContext('2d').drawImage(src, 0, 0);
    c.style.width = (src.width * scale) + 'px';
    c.style.height = (src.height * scale) + 'px';
    c.className = 'px' + (cls ? ' ' + cls : '');
    c.setAttribute('aria-hidden', 'true');
    if (key) c.setAttribute('data-px', key);
    return c;
  }
  PXUI.show = show;
  function rgb(hex) {
    const s = hex.replace('#', '');
    const n = parseInt(s.length === 3 ? s.split('').map(function (c) { return c + c; }).join('') : s, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2); }).join(''); }
  function mix(a, b, t) { const x = rgb(a), y = rgb(b); return hex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * t; })); }
  PXUI.mix = mix;

  // ---------------- 英数字ドット文字 (5×7) ----------------
  const GLYPH = {
    '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110',
    '2': '01110 10001 00001 00010 00100 01000 11111', '3': '11110 00001 00001 01110 00001 00001 11110',
    '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
    '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000',
    '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00010 01100',
    A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
    C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
    E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
    G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
    I: '111 010 010 010 010 010 111', J: '00111 00010 00010 00010 00010 10010 01100',
    K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
    M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
    O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
    Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
    S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
    U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
    W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
    Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
    '!': '1 1 1 1 1 0 1', '?': '01110 10001 00001 00010 00100 00000 00100',
    '+': '00000 00100 00100 11111 00100 00100 00000', '-': '0000 0000 0000 1111 0000 0000 0000',
    'x': '00000 00000 10001 01010 00100 01010 10001', '×': '00000 00000 10001 01010 00100 01010 10001',
    '.': '00 00 00 00 00 11 11', ':': '0 1 1 0 1 1 0', '/': '00001 00010 00010 00100 01000 01000 10000',
    '%': '11001 11010 00010 00100 01000 01011 10011', ' ': '000 000 000 000 000 000 000'
  };
  // 太字では 1 列ずらして重ねるので、隙間が 1px の字は専用の形を使う (ずらさない)
  const BOLD_GLYPH = {
    W: '1100011 1100011 1100011 1101011 1111111 1110111 1100011', M: '1100011 1110111 1111111 1101011 1100011 1100011 1100011',
    N: '110011 111011 111011 111111 110111 110111 110011'
  };
  const GLYPH_ROWS = {}, BOLD_ROWS = {};
  Object.keys(GLYPH).forEach(function (k) { GLYPH_ROWS[k] = GLYPH[k].split(' '); });
  Object.keys(BOLD_GLYPH).forEach(function (k) { BOLD_ROWS[k] = BOLD_GLYPH[k].split(' '); });
  const wordCache = new Map();
  /** 文字列 → 1 倍の canvas (縁取り・影・上下の明暗つき) */
  function wordSrc(str, o) {
    const key = [str, o.color, o.hi, o.lo, o.outline, o.shadow, o.bold ? 1 : 0].join('|');
    if (wordCache.has(key)) return wordCache.get(key);
    const B = o.bold ? 1 : 0, gap = o.outline ? 2 : 1, pad = o.outline ? 1 : 0, sh = o.shadow ? 1 : 0;
    const chars = String(str).toUpperCase().split('').map(function (ch) {
      if (B && BOLD_ROWS[ch]) return { rows: BOLD_ROWS[ch], b: 0 };
      return { rows: GLYPH_ROWS[ch] || GLYPH_ROWS['?'], b: B };
    });
    let w = 0;
    chars.forEach(function (g, i) { w += g.rows[0].length + g.b + (i ? gap : 0); });
    const W = w + pad * 2 + sh, H = 7 + pad * 2 + sh;
    const mask = new Uint8Array(W * H);
    let x0 = pad;
    chars.forEach(function (ch) {
      const g = ch.rows;
      for (let y = 0; y < 7; y++) for (let x = 0; x < g[y].length; x++) {
        if (g[y][x] !== '1') continue;
        for (let b = 0; b <= ch.b; b++) mask[(y + pad) * W + x0 + x + b] = 1;
      }
      x0 += g[0].length + ch.b + gap;
    });
    const c = canvas(W, H), g2 = c.getContext('2d');
    const at = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x]; };
    if (o.outline) {
      g2.fillStyle = o.outline;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (at(x, y)) continue;
        if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) || at(x + 1, y + 1)) g2.fillRect(x, y, 1, 1);
      }
    }
    if (sh) {
      g2.fillStyle = o.shadow;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x - 1, y - 1) && !at(x, y)) g2.fillRect(x, y, 1, 1);
    }
    const color = o.color || PAL.white, hi = o.hi || color, lo = o.lo || color;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!at(x, y)) continue;
      const row = y - pad;
      g2.fillStyle = row <= 1 ? hi : row >= 5 ? lo : color;
      g2.fillRect(x, y, 1, 1);
    }
    wordCache.set(key, c);
    return c;
  }
  PXUI.word = function (str, o) {
    o = Object.assign({ scale: 2, outline: INK }, o || {});
    return show(wordSrc(str, o), o.scale, null, 'pxw' + (o.cls ? ' ' + o.cls : ''));
  };
  /** 数字・英字の配色プリセット */
  PXUI.TONE = {
    white: { color: '#fffdf4', hi: '#ffffff', lo: '#c9c6d8' },
    gold: { color: '#f2c14e', hi: '#fff3b0', lo: '#c07a1e' },
    red: { color: '#ff5a64', hi: '#ffc0c4', lo: '#a8202f' },
    weak: { color: '#ffd84a', hi: '#fffbd0', lo: '#e8434f' },
    res: { color: '#9fb4d8', hi: '#e2ecff', lo: '#5a6f9a' },
    heal: { color: '#5fd68a', hi: '#d0ffe0', lo: '#23804f' },
    block: { color: '#9cc9ff', hi: '#e6f2ff', lo: '#3f79c4' },
    brk: { color: '#ff7a3d', hi: '#fff0a0', lo: '#c0242f' }
  };

  // ---------------- 日本語のドット文字 ----------------
  PXUI.jp = function (str, o) {
    o = o || {};
    const src = PX.text(str, { size: o.size || 16, color: o.color || PAL.white, shadow: o.shadow === undefined ? INK : o.shadow, outline: o.outline || null, bold: !!o.bold });
    return show(src, o.scale || 1, null, 'pxj' + (o.cls ? ' ' + o.cls : ''));
  };
  /** 見出し・ボタン用: ドット文字の画像と、読み上げ用の文字を並べた span */
  PXUI.label = function (str, o) {
    const span = document.createElement('span');
    span.className = 'pxl' + (o && o.cls ? ' ' + o.cls : '');
    span.appendChild(PXUI.jp(str, o));
    const sr = document.createElement('span');
    sr.className = 'sr-only'; sr.textContent = str;
    span.appendChild(sr);
    return span;
  };

  // ---------------- アイコンのドット化 (SVG → 4 倍で描いて多数決で縮める) ----------------
  const iconSrc = new Map();
  const SUB = 4;
  function iconStyle(main, shade, acc) {
    return '.s{fill:' + shade + ';fill-opacity:1}.k{fill:' + main + ';stroke:none}.a{stroke:' + acc + '}.af{fill:' + acc + ';stroke:none}.kb{fill:' + INK + ';stroke:' + main + '}.thin{stroke-width:1.4}';
  }
  function nearest(c, pal) {
    let best = pal[0], bd = 1e9;
    pal.forEach(function (p) { const d = (c[0] - p[0]) * (c[0] - p[0]) + (c[1] - p[1]) * (c[1] - p[1]) + (c[2] - p[2]) * (c[2] - p[2]); if (d < bd) { bd = d; best = p; } });
    return best;
  }
  function rasterIcon(svgEl, size, main, acc, done) {
    const shade = mix(main, INK, 0.62), inner = size - 2;
    const svg = svgEl.cloneNode(true);
    svg.removeAttribute('class'); svg.removeAttribute('style');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', String(inner * SUB)); svg.setAttribute('height', String(inner * SUB));
    svg.setAttribute('color', main);
    svg.setAttribute('stroke-width', '2.1');
    const st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    st.textContent = iconStyle(main, shade, acc);
    svg.insertBefore(st, svg.firstChild);
    const img = new Image();
    img.onload = function () {
      const big = canvas(inner * SUB, inner * SUB), bg = big.getContext('2d');
      bg.drawImage(img, 0, 0, inner * SUB, inner * SUB);
      const d = bg.getImageData(0, 0, inner * SUB, inner * SUB).data;
      const pal = [rgb(main), rgb(shade), rgb(acc), rgb(INK), rgb(mix(main, '#ffffff', 0.5))];
      const out = canvas(size, size), og = out.getContext('2d'), im = og.createImageData(size, size), o = im.data;
      for (let y = 0; y < inner; y++) for (let x = 0; x < inner; x++) {
        let n = 0, r = 0, gg = 0, b = 0;
        for (let sy = 0; sy < SUB; sy++) for (let sx = 0; sx < SUB; sx++) {
          const i = ((y * SUB + sy) * inner * SUB + x * SUB + sx) * 4;
          if (d[i + 3] > 110) { n++; r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
        }
        if (n < 6) continue;
        const c = nearest([r / n, gg / n, b / n], pal), j = ((y + 1) * size + x + 1) * 4;
        o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = 255;
      }
      // 1px の暗い縁取り
      const ink = rgb(INK), copy = new Uint8ClampedArray(o);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const j = (y * size + x) * 4;
        if (copy[j + 3]) continue;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (q) { const nx = x + q[0], ny = y + q[1]; return nx >= 0 && ny >= 0 && nx < size && ny < size && copy[(ny * size + nx) * 4 + 3]; });
        if (nb) { o[j] = ink[0]; o[j + 1] = ink[1]; o[j + 2] = ink[2]; o[j + 3] = 255; }
      }
      og.putImageData(im, 0, 0);
      done(out);
    };
    img.onerror = function () { done(null); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  }
  function redraw(key, src) {
    document.querySelectorAll('canvas[data-px="' + key + '"]').forEach(function (c) {
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(src, 0, 0);
    });
  }
  const ICON_MAIN = { element: function (k) { return PXUI.EL[k] || PAL.n; }, status: null, ui: null, relic: null };
  /** kind: 'element' | 'status' | 'ui' | 'relic' | 'event' | 'cardType' */
  PXUI.icon = function (kind, key, o) {
    o = o || {};
    const size = o.size || 16, accent = G.Icons.accent(kind === 'element' ? 'element' : kind, key);
    const main = o.color || (ICON_MAIN[kind] ? ICON_MAIN[kind](key) : accent || '#e8e4d8');
    const acc = accent || main;
    const ck = 'ico:' + kind + ':' + key + ':' + size + ':' + main;
    let ent = iconSrc.get(ck);
    if (!ent) {
      ent = { cv: canvas(size, size), ready: false };
      iconSrc.set(ck, ent);
      const fn = G.Icons[kind];
      if (fn) rasterIcon(fn(key), size, main, acc, function (cv) { if (!cv) return; ent.cv = cv; ent.ready = true; redraw(ck, cv); });
    }
    return show(ent.cv, o.scale || 1, ck, 'pxi');
  };
  /** よく使うアイコンを先に描いておく (戦闘画面で空のまま一瞬見えるのを防ぐ) */
  PXUI.preload = function () {
    Object.keys(PXUI.EL).forEach(function (el) { PXUI.icon('element', el, { size: 14 }); PXUI.icon('element', el, { size: 24 }); });
    Object.keys(G.STATUS || {}).forEach(function (k) { PXUI.icon('status', k, { size: 16 }); });
  };

  // ---------------- 敵の立ち絵 ----------------
  PXUI.enemy = function (id, size, scale) {
    const src = PX.enemySprite(id, size);
    return show(src, scale || 1, 'enemy:' + id + '@' + size, 'pxe');
  };
  PX.onReady(function () {
    document.querySelectorAll('canvas[data-px^="enemy:"]').forEach(function (c) {
      const m = /^enemy:(.+)@(\d+)$/.exec(c.getAttribute('data-px'));
      if (!m) return;
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(PX.enemySprite(m[1], Number(m[2])), 0, 0);
    });
  });

  // ---------------- 主人公 (戦闘・カットイン用) ----------------
  // 頭巾つきの外套を羽織った探索者。右向きで短剣を構える。C/c が属性色 (外套)
  const HERO = [
    '........kkkk..........',
    '.......kCCCCk.........',
    '......kCCCCCCk........',
    '.....kCCCCCCCCk.......',
    '.....kCCckkkkCk.......',
    '.....kCkhhssssk.......',
    '.....kCkhsssesk.......',
    '.....kCkhSsssSk.......',
    '.....kkkrrrrrk........',
    '...kkrrrrrrrrrk.......',
    '..krrppkCCCCCCk.......',
    '.krpk.kCCCCCcCCk......',
    '..kk.kCCcCCCcCkssk....',
    '.....kCCcCCBBBkssgkk..',
    '.....kCCcCCBBkkgwwwwk.',
    '.....kCCCcCCCk.kkkkk..',
    '....kcCCCcCCCCk.......',
    '....kcCCCCcCCCCk......',
    '...kccCCCCCcCCCk......',
    '...kcccccccccccck.....',
    '.....kbbk...kbbk......',
    '.....kbbk...kbbbk.....',
    '....kkkkk...kkkkkk....'
  ];
  const heroCache = new Map();
  PXUI.hero = function (el, o) {
    o = o || {};
    const key = el + '|' + (o.silhouette || '');
    let src = heroCache.get(key);
    if (!src) {
      const C = PXUI.EL[el] || PAL.n, c = PXUI.EL_DK[el] || PAL.nDk;
      const pal = o.silhouette
        ? { k: o.silhouette, C: o.silhouette, c: o.silhouette, h: o.silhouette, s: o.silhouette, S: o.silhouette, e: o.silhouette, r: o.silhouette, p: o.silhouette, B: o.silhouette, b: o.silhouette, w: o.silhouette, g: o.silhouette }
        : { k: INK, C: C, c: c, h: '#4a2e22', s: '#f2c9a0', S: '#c98f6a', e: INK, r: '#e8e4d8', p: '#a7a29a', B: '#7a5530', b: '#2b2645', w: '#eef6ff', g: PAL.gold };
      src = PX.sprite(HERO, pal);
      heroCache.set(key, src);
    }
    return show(src, o.scale || 2, null, 'pxh');
  };

  // ---------------- シールドの目盛り ----------------
  const PIP_FULL = ['.kkkkk.', 'kwWWWbk', 'kWWWWbk', 'kWWWWbk', 'kWWWbbk', '.kWbbk.', '..kbk..', '...k...'];
  const PIP_EMPTY = ['.kkkkk.', 'kdddddk', 'kdkdddk', 'kddkddk', 'kdddkdk', '.kdddk.', '..kdk..', '...k...'];
  const pipSrc = {};
  PXUI.pip = function (full, scale) {
    const k = full ? 'f' : 'e';
    if (!pipSrc[k]) pipSrc[k] = PX.sprite(full ? PIP_FULL : PIP_EMPTY, { k: INK, w: '#ffffff', W: '#a8d8ff', b: '#4a7fd0', d: '#262245' });
    return show(pipSrc[k], scale || 2, null, 'pip' + (full ? ' is-full' : ' is-empty'));
  };

  // ---------------- 背景 (ディザ付きの低解像度画) ----------------
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; });
  function bay(x, y) { return BAYER[(y & 3) * 4 + (x & 3)]; }
  function Buf(w, hgt) {
    const c = canvas(w, hgt), g = c.getContext('2d'), im = g.createImageData(w, hgt), d = im.data;
    const b = {
      w: w, h: hgt,
      set: function (x, y, col) {
        x |= 0; y |= 0;
        if (x < 0 || y < 0 || x >= w || y >= hgt) return;
        const i = (y * w + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
      },
      get: function (x, y) { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; },
      /** 縦方向のディザグラデーション。stops: 色の配列 (上から等間隔) */
      vgrad: function (x0, y0, ww, hh, stops) {
        const cs = stops.map(rgb);
        for (let y = 0; y < hh; y++) {
          const p = y / Math.max(1, hh - 1) * (cs.length - 1), i = Math.min(cs.length - 2, Math.floor(p)), f = p - i;
          for (let x = 0; x < ww; x++) b.set(x0 + x, y0 + y, f > bay(x0 + x, y0 + y) ? cs[i + 1] : cs[i]);
        }
      },
      /** 円形に明るさを足す (ディザで段階的に) */
      glow: function (cx, cy, r, col, strength) {
        const c2 = rgb(col);
        for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          if (x < 0 || y < 0 || x >= w || y >= hgt) continue;
          const t = 1 - Math.hypot(x - cx, (y - cy) * 1.15) / r;
          if (t <= 0) continue;
          const k = Math.min(1, t * strength), lv = Math.floor(k * 4) / 4 + (k * 4 % 1 > bay(x, y) ? 0.25 : 0);
          if (lv <= 0) continue;
          const o = b.get(x, y);
          b.set(x, y, [o[0] + (c2[0] - o[0]) * lv * 0.6, o[1] + (c2[1] - o[1]) * lv * 0.6, o[2] + (c2[2] - o[2]) * lv * 0.6]);
        }
      },
      rect: function (x0, y0, ww, hh, col) { const c2 = rgb(col); for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) b.set(x0 + x, y0 + y, c2); },
      done: function () { g.putImageData(im, 0, 0); return c; }
    };
    return b;
  }
  function rnd(seed) { let s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  const BW = 200, BH = 112, HORIZON = 66;
  /** 床: 奥へ行くほど詰まる横線と、消失点へ向かう縦線 */
  function floor(b, top, stops, line, lit) {
    b.vgrad(0, top, BW, BH - top, stops);
    const lc = rgb(line), vx = BW / 2;
    let yy = top + 2, step = 2;
    while (yy < BH) { for (let x = 0; x < BW; x++) if ((x + yy) % 2 === 0 || step > 5) b.set(x, yy, lc); step += 1.4; yy += Math.round(step); }
    for (let k = -8; k <= 8; k++) {
      const xb = vx + k * 30;
      for (let y = top; y < BH; y++) { const t = (y - top) / (BH - top); const x = vx + (xb - vx) * (0.25 + t * 0.75); if ((y & 1) === 0) b.set(x, y, lc); }
    }
    if (lit) b.glow(BW / 2, top + (BH - top) * 0.45, 70, lit, 0.9);
  }
  function torchBack(b) {
    b.vgrad(0, 0, BW, HORIZON, ['#0c0710', '#1a0f18', '#2a1820', '#341d22']);
    // 石積み
    const r = rnd(7), mort = rgb('#120a10');
    for (let row = 0; row * 8 < HORIZON; row++) {
      const y = row * 8, off = row % 2 ? 8 : 0;
      for (let x = 0; x < BW; x++) b.set(x, y, mort);
      for (let x = -off; x < BW; x += 16) {
        for (let yy = y + 1; yy < y + 8 && yy < HORIZON; yy++) b.set(x, yy, mort);
        const v = r();
        if (v > 0.72) for (let yy = y + 2; yy < y + 7; yy++) for (let xx = x + 2; xx < x + 14; xx++) if ((xx + yy) % 3 === 0) b.set(xx, yy, rgb('#3e2428'));
        b.set(x + 1, y + 1, rgb('#4a2c2c'));
      }
    }
    [[38, 26], [162, 26]].forEach(function (p) {
      b.glow(p[0], p[1], 46, '#ff9a3d', 1.6);
      b.rect(p[0] - 2, p[1] + 4, 5, 3, '#2a1a12'); b.rect(p[0] - 1, p[1] + 7, 3, 8, '#3a2618');
      b.rect(p[0] - 2, p[1] - 3, 5, 7, '#c83a1f'); b.rect(p[0] - 1, p[1] - 6, 3, 9, '#ff9a3d'); b.rect(p[0], p[1] - 7, 1, 8, '#ffe08a');
    });
    floor(b, HORIZON, ['#2a1a1e', '#3a2426', '#4a2e2a', '#3a2222'], '#1a0e12', '#ff8a3d');
  }
  function iceBack(b) {
    b.vgrad(0, 0, BW, HORIZON, ['#050a1c', '#0c1838', '#163060', '#1e4078']);
    const r = rnd(11);
    // 結晶の壁
    for (let i = 0; i < 26; i++) {
      const cx = r() * BW, base = HORIZON, hh = 14 + r() * 40, ww = 4 + r() * 8, col = rgb(r() > 0.5 ? '#2a5a9a' : '#3a74b8'), hi = rgb('#8fd8ff');
      for (let y = 0; y < hh; y++) { const half = ww * (y / hh); for (let x = -half; x <= half; x++) b.set(cx + x, base - hh + y, x < -half + 1 ? hi : col); }
    }
    // つらら
    for (let x = 0; x < BW; x += 3 + Math.floor(r() * 5)) {
      const len = 4 + Math.floor(r() * 18);
      for (let y = 0; y < len; y++) { const wv = Math.max(0, Math.round(2 * (1 - y / len))); for (let k = -wv; k <= wv; k++) b.set(x + k, y, rgb(k === -wv ? '#e6f6ff' : '#6cb8f0')); }
    }
    b.glow(BW / 2, 30, 80, '#5cc8ff', 0.5);
    floor(b, HORIZON, ['#183660', '#204a80', '#285a96', '#1a3a6c'], '#4a8ac8', '#bfeaff');
    for (let i = 0; i < 40; i++) b.set(r() * BW, HORIZON + 4 + r() * (BH - HORIZON - 4), rgb('#ffffff'));
  }
  function abyssBack(b) {
    b.vgrad(0, 0, BW, HORIZON, ['#04020a', '#0a0418', '#160828', '#2a0f42']);
    const r = rnd(23);
    for (let i = 0; i < 70; i++) b.set(r() * BW, r() * HORIZON, rgb(r() > 0.7 ? '#ffffff' : '#b77cff'));
    // 宙に浮く岩
    for (let i = 0; i < 7; i++) {
      const cx = r() * BW, cy = 10 + r() * 40, rw = 5 + r() * 10, rh = 3 + r() * 5;
      for (let y = -rh; y <= rh * 1.6; y++) for (let x = -rw; x <= rw; x++) {
        const k = y < 0 ? (x * x) / (rw * rw) + (y * y) / (rh * rh) : (x * x) / (rw * rw) + (y * y) / (rh * rh * 2.6);
        if (k <= 1) b.set(cx + x, cy + y, rgb(y < -rh + 1.5 ? '#8a5ad0' : '#1e1430'));
      }
    }
    // 折れた柱
    [[16, 30], [184, 22]].forEach(function (p) {
      for (let y = p[1]; y < HORIZON; y++) for (let x = -6; x <= 6; x++) b.set(p[0] + x, y, rgb(x === -6 ? '#5a3a8a' : x > 3 ? '#0e0818' : '#24183a'));
    });
    b.glow(BW / 2, HORIZON, 90, '#b06cff', 0.8);
    floor(b, HORIZON, ['#1a1028', '#24163a', '#1a1030', '#0e0818'], '#3a2266', '#8a4ae0');
  }
  const backCache = {};
  PXUI.backdrop = function (act) {
    const k = String(act);
    if (!backCache[k]) {
      const b = Buf(BW, BH);
      (act === 1 ? iceBack : act === 2 ? abyssBack : torchBack)(b);
      backCache[k] = b.done().toDataURL();
    }
    return backCache[k];
  };

  /** 画面の背景タイル (32×32、目立たない明るさ) */
  const tileCache = {};
  PXUI.tile = function (act) {
    const k = String(act);
    if (tileCache[k]) return tileCache[k];
    const b = Buf(32, 32), r = rnd(5 + (typeof act === 'number' ? act : 9));
    if (act === 'title') {
      b.vgrad(0, 0, 32, 32, ['#0a0d26', '#0a0d26']);
      for (let i = 0; i < 5; i++) b.set(r() * 32, r() * 32, rgb(r() > 0.5 ? '#3b3a63' : '#5a5f8c'));
      b.set(7, 9, rgb('#8d93b8'));
    } else if (act === 1) {
      b.vgrad(0, 0, 32, 32, ['#0a1430', '#0c1838']);
      for (let i = 0; i < 32; i++) { b.set(i, i, rgb('#13244a')); b.set((i + 16) % 32, i, rgb('#13244a')); }
      b.set(5, 20, rgb('#2a4a7a')); b.set(22, 6, rgb('#2a4a7a'));
    } else if (act === 2) {
      b.vgrad(0, 0, 32, 32, ['#0a0614', '#0c0718']);
      for (let i = 0; i < 4; i++) b.set(r() * 32, r() * 32, rgb('#2a1a44'));
      for (let x = 0; x < 32; x++) { b.set(x, 15, rgb('#120a20')); }
      for (let y = 0; y < 15; y++) b.set(10, y, rgb('#120a20'));
      for (let y = 16; y < 32; y++) b.set(26, y, rgb('#120a20'));
    } else {
      b.vgrad(0, 0, 32, 32, ['#140c14', '#160d16']);
      const m = rgb('#0c070c');
      for (let x = 0; x < 32; x++) { b.set(x, 0, m); b.set(x, 16, m); }
      for (let y = 0; y < 16; y++) { b.set(0, y, m); b.set(16, y + 16, m); }
      b.set(1, 1, rgb('#24161e')); b.set(17, 17, rgb('#24161e'));
    }
    tileCache[k] = b.done().toDataURL();
    return tileCache[k];
  };

  PXUI.preload();
})(globalThis.G);
