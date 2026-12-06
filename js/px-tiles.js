/* px-tiles.js — 探索画面のドット絵 (タイル・置物・主人公・小さな演出)。すべてコードで描く自作の絵。
   方針: 16bit 機の RPG らしく、黒に近い縁取り・3〜4段の陰影・左上からの光。
         床と壁はひと目で区別できるように (壁は「上面=暗い」「正面=レンガ」、床は明るい石畳)。
   公開 (G.PX.Tiles):
     T                                1マスの大きさ (16)
     THEMES[theme]                    テーマ別のパレット ('torch' | 'ice' | 'abyss')
     buildLayer(mi, theme, isOpen)    マップ全体の動かない部分を描いた canvas。isOpen(ch,x,y) で扉・門・階段の開閉を渡す
     drawAnim(g, mi, theme, x0,y0,x1,y1, t, isOpen)   松明の炎・水面・氷のきらめきなど動く部分を (タイル座標の範囲で) 描く
     lights(mi)                       光源の一覧 [{x,y,r,col}] (暗い階で使う。タイル座標の中心)
     obj(kind, on)                    置物の絵: chest / spring / anvil / altar / switch / sign / merchant / npc。on=使用済み・作動済み
     hero(el, dir, frame)             主人公 (属性で色違い)。dir 0上 1右 2下 3左、frame 0=立ち 1,2=歩き
     fx(name, frame)                  'alert' (！) / 'what' (？) / 'zz' / 'sparkle' (0..3) */
(function (G) {
  'use strict';
  const PX = G.PX;
  const T = 16;
  const INK = PX.PAL.ink;

  // ---------------- 小道具 ----------------
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  /** 座標から決まる疑似乱数 (0..1)。同じマスは毎回同じ模様になる */
  function hash(x, y, i) {
    let n = (x * 374761393 + y * 668265263 + (i || 0) * 2147483647) | 0;
    n = (n ^ (n >>> 13)) * 1274126177 | 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function px(g, x, y, c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  /** 市松のディザ (半透明の代わりに 1px おきに塗る) */
  function dither(g, x, y, w, h, c, phase) {
    g.fillStyle = c;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (((x + i + y + j + (phase || 0)) & 1) === 0) g.fillRect(x + i, y + j, 1, 1);
  }

  // ---------------- テーマ別パレット ----------------
  const THEMES = {
    torch: {
      floor: ['#7a6250', '#957a60', '#58463a', '#36282a'],   // 地 / 明 / 暗 / 目地
      floor2: ['#6c5a4c', '#86705c', '#4e3f36', '#33262a'],
      moss: '#5f6a3a',
      face: ['#8e6046', '#b8845c', '#603e30', '#2a1a1c'],    // レンガ / 明 / 暗 / 目地
      cap: ['#d6aa7c', '#8a5c44'],
      top: ['#2a1c22', '#3a2930'], rim: ['#a87c5c', '#62443a'],
      pillar: ['#a89580', '#d4c2a4', '#706050', '#4a3c34'],
      water: ['#1d2e5a', '#2e4a8a', '#7aa2e0'],
      ice: ['#9fd8ee', '#e0f6ff', '#6cb0d8', '#4a88b8'],
      stair: ['#7a6250', '#4e3d33', '#2a1d1d', '#120c0e'],
      shadow: 'rgba(20,8,6,0.55)', light: 'rgba(255,170,90,', glow: '#ffb35a'
    },
    ice: {
      floor: ['#5f7298', '#8299c4', '#40507a', '#262f4c'],
      floor2: ['#566890', '#7489b4', '#3a4870', '#232b48'],
      moss: '#86a8d0',
      face: ['#506aa0', '#86a4dc', '#34467a', '#18203e'],
      cap: ['#e4f4ff', '#7890c4'],
      top: ['#121834', '#1c2446'], rim: ['#a6c4ee', '#46598c'],
      pillar: ['#a8d4f0', '#effaff', '#6a9cd0', '#3a5c94'],
      water: ['#132a66', '#24489a', '#86b8f4'],
      ice: ['#a8def2', '#eafaff', '#76bade', '#4c8cc0'],
      stair: ['#5f7298', '#3b4a6c', '#1e2644', '#0c1024'],
      shadow: 'rgba(6,10,30,0.55)', light: 'rgba(150,210,255,', glow: '#9fe0ff'
    },
    town: {
      floor: ['#8c8a78', '#aca896', '#6a6858', '#46443a'],
      floor2: ['#7c8a66', '#98a87e', '#5c6a48', '#3c4632'],
      moss: '#6a9a4a',
      face: ['#b07a52', '#d8a070', '#7a5034', '#3a2416'],
      cap: ['#e8c090', '#9a6a44'],
      top: ['#3a2a22', '#4c382c'], rim: ['#c09068', '#704c34'],
      pillar: ['#b8b0a0', '#e0d8c8', '#888070', '#5a5448'],
      water: ['#1d4a8a', '#3a7ad0', '#a8d8ff'],
      ice: ['#9fd8ee', '#e0f6ff', '#6cb0d8', '#4a88b8'],
      stair: ['#8c8a78', '#5c5a4c', '#3a382e', '#1a1814'],
      shadow: 'rgba(30,20,10,0.4)', light: 'rgba(255,200,120,', glow: '#ffd08a'
    },
    abyss: {
      floor: ['#3e3256', '#58487a', '#2a2140', '#160f22'],
      floor2: ['#382d4e', '#4e406e', '#251d3a', '#140e20'],
      moss: '#3a6a74',
      face: ['#4c3a6c', '#7660a0', '#2e2246', '#110a1c'],
      cap: ['#a490d0', '#4c3a6c'],
      top: ['#0b0712', '#150e22'], rim: ['#7660a0', '#2e2246'],
      pillar: ['#6a5a8c', '#9a88c0', '#443866', '#261c3c'],
      water: ['#120c2a', '#2a1c5a', '#8a6ae0'],
      ice: ['#9fd8ee', '#e0f6ff', '#6cb0d8', '#4a88b8'],
      stair: ['#3e3256', '#261d3a', '#120c1e', '#05030a'],
      shadow: 'rgba(4,0,10,0.6)', light: 'rgba(190,140,255,', glow: '#c9a0ff'
    }
  };

  // ---------------- 地形の分類 ----------------
  const WALLISH = { '#': 1, 'T': 1 };
  function tileOf(mi, x, y) { return (x < 0 || y < 0 || x >= mi.w || y >= mi.h) ? '#' : mi.tiles[y][x]; }
  function isWall(mi, x, y) { return !!WALLISH[tileOf(mi, x, y)]; }
  /** 下が壁でない壁 = 正面 (レンガが見える面) */
  function isFace(mi, x, y) { return isWall(mi, x, y) && !isWall(mi, x, y + 1); }
  /** 影を落とす (壁・扉・門・柱など背の高いもの) */
  function tall(mi, x, y) { const c = tileOf(mi, x, y); return !!WALLISH[c] || c === '+' || c === 'G' || c === '<'; }

  // ---------------- 床 ----------------
  function floor(g, P, x, y, ox, oy, alt) {
    const C = alt ? P.floor2 : P.floor;
    rect(g, ox, oy, T, T, C[0]);
    // 石畳: 上下2段、段ごとに継ぎ目をずらす
    const s1 = 4 + Math.floor(hash(x, y, 1) * 8), s2 = 2 + Math.floor(hash(x, y, 2) * 10);
    const stones = [[0, 0, s1, 8], [s1, 0, T - s1, 8], [0, 8, s2, 8], [s2, 8, T - s2, 8]];
    stones.forEach(function (s, i) {
      const sx = ox + s[0], sy = oy + s[1], sw = s[2], sh = s[3];
      if (sw <= 1) return;
      // 石ごとに明るさを少し変える
      if (hash(x, y, 10 + i) < 0.3) rect(g, sx, sy, sw, sh, C[2]);
      else if (hash(x, y, 10 + i) > 0.85) rect(g, sx, sy, sw, sh, C[1]);
      rect(g, sx, sy, sw, 1, C[1]);              // 上辺: 光
      rect(g, sx, sy, 1, sh, C[1]);              // 左辺: 光
      rect(g, sx, sy + sh - 1, sw, 1, C[3]);     // 下の目地
      rect(g, sx + sw - 1, sy, 1, sh, C[3]);     // 右の目地
      rect(g, sx + sw - 2, sy + 1, 1, sh - 2, C[2]);
    });
    // 小さなひび・粒
    for (let i = 0; i < 3; i++) {
      if (hash(x, y, 20 + i) < 0.55) px(g, ox + 2 + Math.floor(hash(x, y, 30 + i) * 12), oy + 2 + Math.floor(hash(x, y, 40 + i) * 12), C[2]);
    }
    if (alt && hash(x, y, 50) < 0.6) { // 苔・霜・燐光
      const mx = ox + 3 + Math.floor(hash(x, y, 51) * 8), my = oy + 3 + Math.floor(hash(x, y, 52) * 8);
      dither(g, mx, my, 4, 3, P.moss, 0);
    }
  }
  /** 壁ぎわの床に落ちる影 (光は左上から) */
  function floorShadow(g, P, mi, x, y, ox, oy) {
    if (tall(mi, x, y - 1)) { rect(g, ox, oy, T, 2, P.shadow); dither(g, ox, oy + 2, T, 2, P.shadow, 0); }
    if (tall(mi, x - 1, y)) { rect(g, ox, oy, 2, T, P.shadow); dither(g, ox + 2, oy, 1, T, P.shadow, 1); }
    else if (tall(mi, x - 1, y - 1) && !tall(mi, x, y - 1)) dither(g, ox, oy, 3, 3, P.shadow, 0);
  }

  // ---------------- 壁 ----------------
  function wallFace(g, P, x, y, ox, oy) {
    const F = P.face;
    rect(g, ox, oy, T, T, F[3]);
    // 上端の笠石 (ここから上が壁の上面だと分かるように)
    rect(g, ox, oy, T, 3, P.cap[1]); rect(g, ox, oy, T, 1, P.cap[0]);
    // レンガ: 高さ4 (3+目地1)、段ごとに半分ずらす
    for (let r = 0; r < 3; r++) {
      const by = oy + 3 + r * 4, off = (r + y) & 1 ? 4 : 0;
      for (let bx = -8 + off; bx < T; bx += 8) {
        const x0 = Math.max(0, bx), x1 = Math.min(T, bx + 7);
        if (x1 - x0 <= 0) continue;
        const v = hash(x * 3 + bx, y * 5 + r, 7);
        rect(g, ox + x0, by, x1 - x0, 3, v < 0.2 ? F[2] : F[0]);
        rect(g, ox + x0, by, x1 - x0, 1, F[1]);
        if (bx >= 0) px(g, ox + x0, by + 1, F[1]);
        rect(g, ox + x0, by + 2, x1 - x0, 1, F[2]);
        if (v > 0.9) px(g, ox + x0 + 2, by + 1, F[2]);   // 欠け
      }
    }
    // 根元の暗がり
    rect(g, ox, oy + T - 1, T, 1, INK);
  }
  function wallTop(g, P, mi, x, y, ox, oy) {
    rect(g, ox, oy, T, T, P.top[0]);
    // ごく弱い模様 (真っ黒の穴に見えないように)
    for (let i = 0; i < 4; i++) if (hash(x, y, 60 + i) < 0.5) rect(g, ox + Math.floor(hash(x, y, 70 + i) * 14), oy + Math.floor(hash(x, y, 80 + i) * 14), 2, 1, P.top[1]);
    // 床に接する辺に縁 (壁の厚み)
    const L = !isWall(mi, x - 1, y), R = !isWall(mi, x + 1, y), U = !isWall(mi, x, y - 1);
    if (U) { rect(g, ox, oy, T, 1, INK); rect(g, ox, oy + 1, T, 2, P.rim[0]); rect(g, ox, oy + 3, T, 1, P.rim[1]); }
    if (L) { rect(g, ox, oy, 1, T, INK); rect(g, ox + 1, oy, 2, T, P.rim[1]); rect(g, ox + 1, oy, 1, T, P.rim[0]); }
    if (R) { rect(g, ox + T - 1, oy, 1, T, INK); rect(g, ox + T - 3, oy, 2, T, P.rim[1]); }
    if (U && L) rect(g, ox, oy, 1, 1, P.top[0]);
    // 角だけ床に接するとき (内角)
    if (!U && !L && !isWall(mi, x - 1, y - 1)) { px(g, ox, oy, INK); px(g, ox + 1, oy, P.rim[0]); px(g, ox, oy + 1, P.rim[0]); }
    if (!U && !R && !isWall(mi, x + 1, y - 1)) { px(g, ox + T - 1, oy, INK); px(g, ox + T - 2, oy, P.rim[1]); }
    // 下が正面のとき: 上面と正面の境
    if (isFace(mi, x, y + 1)) rect(g, ox, oy + T - 1, T, 1, P.rim[1]);
  }

  // ---------------- 柱・岩 ----------------
  function pillar(g, P, theme, x, y, ox, oy) {
    const C = P.pillar;
    dither(g, ox + 4, oy + 13, 11, 3, P.shadow, 0);   // 右下の影
    if (theme === 'ice') {
      // 氷の岩: 角ばった結晶
      const pts = [[7, 1], [11, 4], [13, 9], [11, 14], [4, 14], [2, 9], [4, 4]];
      g.fillStyle = INK; g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(ox + p[0], oy + p[1]); else g.moveTo(ox + p[0], oy + p[1]); }); g.closePath(); g.fill();
      rect(g, ox + 4, oy + 4, 8, 9, C[0]); rect(g, ox + 5, oy + 2, 4, 2, C[0]);
      rect(g, ox + 3, oy + 7, 1, 5, C[2]); rect(g, ox + 12, oy + 8, 1, 4, C[3]);
      rect(g, ox + 9, oy + 4, 3, 9, C[2]); rect(g, ox + 10, oy + 6, 2, 7, C[3]);
      rect(g, ox + 5, oy + 3, 2, 6, C[1]); px(g, ox + 7, oy + 2, C[1]); px(g, ox + 4, oy + 9, C[1]);
      rect(g, ox + 4, oy + 13, 8, 1, C[3]);
      return;
    }
    // 柱: 台座・円柱・柱頭
    rect(g, ox + 2, oy + 12, 12, 3, INK); rect(g, ox + 3, oy + 12, 10, 2, C[2]); rect(g, ox + 3, oy + 12, 10, 1, C[0]);
    rect(g, ox + 4, oy + 3, 8, 9, INK);
    rect(g, ox + 5, oy + 3, 6, 9, C[0]); rect(g, ox + 5, oy + 3, 1, 9, C[1]); rect(g, ox + 6, oy + 3, 1, 9, C[1]);
    rect(g, ox + 9, oy + 3, 2, 9, C[2]); rect(g, ox + 10, oy + 3, 1, 9, C[3]);
    rect(g, ox + 3, oy + 1, 10, 3, INK); rect(g, ox + 4, oy + 1, 8, 2, C[0]); rect(g, ox + 4, oy + 1, 8, 1, C[1]);
    if (theme === 'abyss') {
      // 折れた柱: 上が欠け、割れ目が光る
      rect(g, ox + 8, oy + 1, 5, 2, P.floor[0]); px(g, ox + 8, oy + 3, INK);
      px(g, ox + 7, oy + 6, '#5ff0e0'); px(g, ox + 8, oy + 7, '#5ff0e0'); px(g, ox + 7, oy + 8, '#5ff0e0');
    }
  }

  // ---------------- 水・氷 ----------------
  function water(g, P, mi, x, y, ox, oy) {
    rect(g, ox, oy, T, T, P.water[0]);
    dither(g, ox, oy + 8, T, 8, P.water[1], y);
    if (tileOf(mi, x, y - 1) !== '~') { rect(g, ox, oy, T, 2, INK); rect(g, ox, oy + 2, T, 1, P.water[1]); }
  }
  function ice(g, P, mi, x, y, ox, oy) {
    const C = P.ice;
    rect(g, ox, oy, T, T, C[0]);
    // 斜めの反射
    for (let i = 0; i < T; i++) {
      const k = (i + Math.floor(hash(x, y, 3) * 6)) % T;
      if (k < 3) px(g, ox + i, oy + T - 1 - i, C[1]);
    }
    if (hash(x, y, 5) < 0.5) { px(g, ox + 3, oy + 4, C[1]); px(g, ox + 4, oy + 4, C[1]); }
    // ひび
    if (hash(x, y, 6) < 0.45) {
      let cx = ox + 2 + Math.floor(hash(x, y, 7) * 10), cy = oy + 6 + Math.floor(hash(x, y, 8) * 6);
      for (let i = 0; i < 5; i++) { px(g, cx, cy, C[3]); cx += 1; cy += hash(x, y, 90 + i) < 0.5 ? -1 : 0; }
    }
    rect(g, ox, oy + T - 1, T, 1, C[2]);
    // 氷でない所との境に白い縁 (滑る範囲がひと目で分かる)
    if (tileOf(mi, x, y - 1) !== '=') rect(g, ox, oy, T, 1, C[1]);
    if (tileOf(mi, x - 1, y) !== '=') rect(g, ox, oy, 1, T, C[1]);
    if (tileOf(mi, x + 1, y) !== '=') rect(g, ox + T - 1, oy, 1, T, C[3]);
    if (tileOf(mi, x, y + 1) !== '=') rect(g, ox, oy + T - 1, T, 1, C[3]);
  }

  // ---------------- 扉・門・階段 ----------------
  function door(g, P, x, y, ox, oy, open) {
    wallFace(g, P, x, y, ox, oy);
    // 石の枠
    rect(g, ox + 1, oy + 2, 14, 14, INK);
    rect(g, ox + 2, oy + 3, 12, 13, P.face[2]);
    if (open) {
      rect(g, ox + 3, oy + 4, 10, 12, '#07050a');
      dither(g, ox + 3, oy + 12, 10, 4, P.floor[2], 0);
      rect(g, ox + 3, oy + 4, 2, 12, '#5a3a1a'); rect(g, ox + 11, oy + 4, 2, 12, '#5a3a1a');  // 開いた扉板
      px(g, ox + 4, oy + 8, '#c8a050'); px(g, ox + 11, oy + 8, '#c8a050');
      return;
    }
    // 木の両開き扉 + 鉄の帯 + 鍵穴
    const W = ['#a8703a', '#c88c4c', '#6a4220'];
    rect(g, ox + 3, oy + 4, 10, 12, W[0]);
    for (let i = 0; i < 5; i++) rect(g, ox + 3 + i * 2, oy + 4, 1, 12, i % 2 ? W[2] : W[1]);
    rect(g, ox + 7, oy + 4, 2, 12, INK); px(g, ox + 7, oy + 4, W[2]);
    rect(g, ox + 3, oy + 6, 10, 1, '#5a5f8c'); rect(g, ox + 3, oy + 12, 10, 1, '#5a5f8c');
    rect(g, ox + 3, oy + 7, 10, 1, '#262245'); rect(g, ox + 3, oy + 13, 10, 1, '#262245');
    rect(g, ox + 6, oy + 8, 4, 4, '#f2c14e'); rect(g, ox + 6, oy + 8, 4, 1, '#ffe8a0'); px(g, ox + 7, oy + 9, INK); px(g, ox + 8, oy + 9, INK); px(g, ox + 7, oy + 10, INK);
    rect(g, ox + 9, oy + 9, 1, 3, '#a8712a');
  }
  function gate(g, P, mi, x, y, ox, oy, open) {
    floor(g, P, x, y, ox, oy, false);
    floorShadow(g, P, mi, x, y, ox, oy);
    // 両脇の溝
    rect(g, ox, oy, 1, T, INK); rect(g, ox + T - 1, oy, 1, T, INK);
    const bars = [2, 6, 10, 14];
    if (open) {
      rect(g, ox, oy, T, 3, INK);
      bars.forEach(function (b) { rect(g, ox + b - 1, oy + 3, 2, 2, '#8d93b8'); px(g, ox + b - 1, oy + 4, INK); });
      return;
    }
    dither(g, ox, oy + 2, T, 14, P.shadow, 1);
    rect(g, ox, oy + 4, T, 2, INK); rect(g, ox, oy + 4, T, 1, '#8d93b8');
    rect(g, ox, oy + 11, T, 2, INK); rect(g, ox, oy + 11, T, 1, '#8d93b8');
    bars.forEach(function (b) {
      rect(g, ox + b - 1, oy, 3, T, INK);
      rect(g, ox + b - 1, oy, 1, T - 1, '#c8cce4'); px(g, ox + b, oy + 15, '#5a5f8c');
      rect(g, ox + b, oy, 1, T - 1, '#5a5f8c');
    });
  }
  function stairsDown(g, P, x, y, ox, oy) {
    const S = P.stair;
    rect(g, ox, oy, T, T, INK);
    for (let i = 0; i < 4; i++) {
      const sy = oy + 1 + i * 4, inset = i;
      rect(g, ox + inset, sy, T - inset * 2, 3, S[Math.min(3, i)]);
      rect(g, ox + inset, sy, T - inset * 2, 1, i < 2 ? P.floor[1] : S[Math.min(3, i)]);
      rect(g, ox + inset, sy + 3, T - inset * 2, 1, INK);
    }
    rect(g, ox, oy, 1, T, P.face[2]); rect(g, ox + T - 1, oy, 1, T, P.face[2]);
  }
  function stairsUp(g, P, x, y, ox, oy) {
    const S = P.stair;
    floor(g, P, x, y, ox, oy, false);
    for (let i = 0; i < 4; i++) {
      const sy = oy + 12 - i * 4;
      rect(g, ox + 1, sy, 14, 4, INK);
      rect(g, ox + 2, sy, 12, 3, i === 3 ? P.floor[1] : S[0]);
      rect(g, ox + 2, sy, 12, 1, P.floor[1]);
    }
    rect(g, ox + 1, oy, 1, T, INK); rect(g, ox + 14, oy, 1, T, INK);
  }

  /** 属性の仕掛け (閉じているとき) */
  function obstacle(g, P, ch, ox, oy) {
    if (ch === '^') { water(g, P, { w: 1, h: 1, tiles: ['^'] }, 0, 0, ox, oy); rect(g, ox + 2, oy + 7, 12, 1, '#a8d8ff'); return; }
    floor(g, P, 0, 0, ox, oy, false);
    if (ch === '%') {
      // いばら: 茶の茎と緑の葉、赤い棘
      for (let i = 0; i < 4; i++) { rect(g, ox + 1 + i * 4, oy + 2, 2, 13, '#5e3218'); rect(g, ox + 2 + i * 4, oy + 3 + (i % 2) * 3, 3, 2, '#3a8a3a'); px(g, ox + i * 4, oy + 6 + i, '#e8434f'); }
      rect(g, ox, oy + 9, T, 2, '#2e5a2a');
    } else if (ch === '!') {
      // 雷の封印扉: 灰色の石扉に黄色の紋章
      rect(g, ox + 1, oy, 14, T, '#5a5f8c'); rect(g, ox + 2, oy + 1, 12, 14, '#8d93b8'); rect(g, ox + 1, oy, 1, T, INK); rect(g, ox + 14, oy, 1, T, INK);
      rect(g, ox + 8, oy + 3, 2, 4, '#ffd84a'); rect(g, ox + 6, oy + 6, 4, 2, '#ffd84a'); rect(g, ox + 6, oy + 8, 2, 4, '#ffd84a');
    } else {
      // 闇の帳: 紫と黒の渦
      dither(g, ox, oy, T, T, '#1a0c2a', 0); dither(g, ox, oy, T, T, '#5a2fa0', 1);
      rect(g, ox + 5, oy + 5, 6, 6, '#120820'); rect(g, ox + 7, oy + 7, 2, 2, '#c8a0ff');
    }
  }

  /** マップ全体の静的な層を描く。isOpen(ch, x, y) が true の扉・門は開いた絵になる */
  function buildLayer(mi, theme, isOpen) {
    const P = THEMES[theme] || THEMES.torch;
    const cv = canvas(mi.w * T, mi.h * T), g = cv.getContext('2d');
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) {
      const ch = mi.tiles[y][x], ox = x * T, oy = y * T;
      switch (ch) {
        case '#': case 'T':
          if (isFace(mi, x, y)) wallFace(g, P, x, y, ox, oy); else wallTop(g, P, mi, x, y, ox, oy);
          break;
        case '~': water(g, P, mi, x, y, ox, oy); break;
        case '*':
          // ひびの入った壁: 閉じていれば壁 + ひび、開けば床
          if (isOpen(ch, x, y)) { floor(g, P, x, y, ox, oy, true); floorShadow(g, P, mi, x, y, ox, oy); }
          else {
            wallFace(g, P, x, y, ox, oy);
            rect(g, ox + 7, oy + 3, 1, 3, INK); rect(g, ox + 8, oy + 6, 1, 3, INK); rect(g, ox + 6, oy + 9, 1, 3, INK); rect(g, ox + 9, oy + 8, 2, 1, INK);
          }
          break;
        case '_':
          floor(g, P, x, y, ox, oy, false); floorShadow(g, P, mi, x, y, ox, oy);
          if (isOpen(ch, x, y)) { for (let i = 0; i < 3; i++) { rect(g, ox + 3 + i * 4, oy + 6, 2, 6, '#8d93b8'); px(g, ox + 3 + i * 4, oy + 5, '#e8e4d8'); } }
          break;
        case '%': case '^': case '!': case '?':
          if (isOpen(ch, x, y)) {
            if (ch === '^') ice(g, P, mi, x, y, ox, oy); else { floor(g, P, x, y, ox, oy, true); floorShadow(g, P, mi, x, y, ox, oy); }
            if (ch === '%') { dither(g, ox + 2, oy + 4, 12, 8, '#2a1a14', 1); }
          } else obstacle(g, P, ch, ox, oy);
          break;
        case '=': ice(g, P, mi, x, y, ox, oy); break;
        case '+': door(g, P, x, y, ox, oy, isOpen(ch, x, y)); break;
        case 'G': gate(g, P, mi, x, y, ox, oy, isOpen(ch, x, y)); break;
        case '>': stairsDown(g, P, x, y, ox, oy); break;
        case '<': stairsUp(g, P, x, y, ox, oy); break;
        case 'o': {
          // 氷の湖の中の岩は氷の上に置く (石畳の四角が浮かないように)
          let icy = 0;
          for (let d = 0; d < 4; d++) if (tileOf(mi, x + [0, 1, 0, -1][d], y + [-1, 0, 1, 0][d]) === '=') icy++;
          if (icy >= 2) ice(g, P, mi, x, y, ox, oy); else { floor(g, P, x, y, ox, oy, false); floorShadow(g, P, mi, x, y, ox, oy); }
          pillar(g, P, theme, x, y, ox, oy);
          break;
        }
        default:
          floor(g, P, x, y, ox, oy, ch === ',' || hash(x, y, 99) < 0.12);
          floorShadow(g, P, mi, x, y, ox, oy);
      }
    }
    (mi.def.houses || []).forEach(function (hs) { house(g, hs); });
    return cv;
  }

  // ---------------- 町の家 ----------------
  // 看板の絵 (8×8)。k=縁 a=主の色 b=明るい色 c=差し色
  const SIGN_ICONS = {
    bed: { c: { a: '#e8434f', b: '#ffffff', c: '#a8712a' }, p: ['........', 'c.......', 'c.bb....', 'caaaaaac', 'caaaaaac', 'cccccccc', 'c......c', '........'] },
    potion: { c: { a: '#3ad06a', b: '#c8ffd8', c: '#8a6a3a' }, p: ['...cc...', '...kk...', '..kaak..', '.kabaak.', '.kbaaak.', '.kaaaak.', '..kkkk..', '........'] },
    hammer: { c: { a: '#c8cce4', b: '#ffffff', c: '#8a5a2c' }, p: ['.kkkkk..', '.kbaak..', '.kkkkk..', '...ck...', '...ck...', '...ck...', '...ck...', '...kk...'] },
    cauldron: { c: { a: '#5fd68a', b: '#c8a0ff', c: '#3a3a4a' }, p: ['..b..a..', '...b.a..', '.kkkkkk.', 'kcaaaack', 'kccccccc', '.kcccck.', '.k....k.', '........'] },
    swords: { c: { a: '#c8cce4', b: '#ffffff', c: '#a8712a' }, p: ['b......b', 'ab....ba', '.ab..ba.', '..abba..', '..baab..', '.cc..cc.', 'cc....cc', 'k......k'] },
    scroll: { c: { a: '#f2e0b0', b: '#ffffff', c: '#a8712a' }, p: ['.cccccc.', '.kaaaak.', '.kabbak.', '.kaaaak.', '.kabbak.', '.kaaaak.', '.cccccc.', '........'] },
    mug: { c: { a: '#f2c14e', b: '#ffffff', c: '#8a5a2c' }, p: ['.bbbb...', '.kkkkk..', '.kaaakkk', '.kaaak.k', '.kaaak.k', '.kaaakkk', '.kkkkk..', '........'] },
    flag: { c: { a: '#4aa8e8', b: '#f2c14e', c: '#8a6a3a' }, p: ['.c......', '.caaaa..', '.cabaaa.', '.caaaa..', '.c......', '.c......', '.c......', 'kkk.....'] },
    book: { c: { a: '#3a8a5a', b: '#f2efe6', c: '#f2c14e' }, p: ['........', '.kkkkkk.', '.kaacak.', '.kaacak.', '.kaacak.', '.kaaaak.', '.kbbbbk.', '.kkkkkk.'] },
    fist: { c: { a: '#c8cce4', b: '#ffffff', c: '#a8712a' }, p: ['......kb', '.....kbk', '....kak.', '.c.kak..', '..ckk...', '..kc....', '.k..c...', 'k.......'] }
  };
  function signIcon(g, name, x, y) {
    const ic = SIGN_ICONS[name]; if (!ic) return;
    ic.p.forEach(function (row, j) {
      for (let i = 0; i < 8; i++) { const ch = row[i]; if (ch && ch !== '.') px(g, x + i, y + j, ch === 'k' ? INK : ic.c[ch]); }
    });
  }
  /** 家を1軒描く: 屋根 (瓦の段) → 壁 (木組み+漆喰 / 石) → 窓・戸口 → 吊り看板 */
  function house(g, hs) {
    const X = hs.x * T, Y = hs.y * T, W = hs.w * T, Hh = hs.h * T, R = hs.roof, stone = hs.style === 'stone';
    const roofH = Math.round(Hh * 0.48), wy = Y + roofH, wh = Hh - roofH;
    // 足元の影
    rect(g, X + 2, Y + Hh - 2, W - 2, 2, 'rgba(30,20,10,0.45)');
    // 壁
    if (stone) {
      rect(g, X + 1, wy, W - 2, wh - 1, '#b8b0a0');
      for (let r = 0; r * 5 < wh - 4; r++) for (let c = 0; c < W; c += 8) {
        const sx = X + 1 + c + (r % 2 ? 4 : 0);
        rect(g, sx, wy + r * 5, 1, 5, '#888070'); rect(g, X + 1, wy + r * 5 + 4, W - 2, 1, '#888070');
        if (hash(c, r, 3) < 0.3) rect(g, sx + 2, wy + r * 5 + 1, 3, 1, '#e0d8c8');
      }
    } else {
      rect(g, X + 1, wy, W - 2, wh - 1, '#ece0c2');
      dither(g, X + 1, wy + wh - 8, W - 2, 4, '#d4c49c', 0);
      // 木組み: 両端・2マスごとの柱、上下の梁
      for (let c = 0; c <= hs.w; c += 2) rect(g, Math.min(X + c * T, X + W - 3), wy, 2, wh - 1, '#6a4428');
      rect(g, X + 1, wy, W - 2, 2, '#6a4428');
    }
    // 土台の石
    rect(g, X + 1, Y + Hh - 4, W - 2, 3, '#7a786a'); rect(g, X + 1, Y + Hh - 4, W - 2, 1, '#a8a696');
    rect(g, X, wy, 1, wh, INK); rect(g, X + W - 1, wy, 1, wh, INK); rect(g, X, Y + Hh - 1, W, 1, INK);
    // 窓 (戸口の左右。中は暖かい灯り)
    const doorX = X + Math.floor(W / 2) - 5, doorW = 10, doorH = Math.min(wh - 3, 15);
    [X + 5, X + W - 14].forEach(function (wx) {
      if (wx + 9 > doorX - 2 && wx < doorX + doorW + 2) return;
      rect(g, wx, wy + 5, 9, 8, INK); rect(g, wx + 1, wy + 6, 7, 6, '#ffd88a'); rect(g, wx + 1, wy + 6, 7, 2, '#fff2c8');
      rect(g, wx + 4, wy + 6, 1, 6, '#6a4428'); rect(g, wx + 1, wy + 9, 7, 1, '#6a4428');
    });
    // 戸口
    const dy = Y + Hh - 3 - doorH;
    rect(g, doorX - 1, dy - 1, doorW + 2, doorH + 1, INK);
    rect(g, doorX, dy, doorW, doorH, stone ? '#3a2a20' : '#7a4a2a');
    if (!stone) { rect(g, doorX + 1, dy + 1, doorW - 2, 1, '#9a6a40'); rect(g, doorX + Math.floor(doorW / 2), dy + 1, 1, doorH - 1, '#5a3218'); px(g, doorX + doorW - 3, dy + Math.floor(doorH / 2), '#f2c14e'); }
    else { rect(g, doorX + 1, dy + 1, doorW - 2, 2, '#5a4430'); for (let i = 1; i < doorW; i += 3) rect(g, doorX + i, dy + 3, 1, doorH - 3, '#8d93b8'); }
    // 屋根
    if (stone) {
      rect(g, X, Y + 6, W, roofH - 6, R[1]);
      for (let c = 0; c < W; c += 8) { rect(g, X + c, Y + 2, 5, 5, R[1]); rect(g, X + c, Y + 2, 5, 1, R[0]); rect(g, X + c - 1, Y + 1, 1, 6, INK); rect(g, X + c + 5, Y + 1, 1, 6, INK); rect(g, X + c, Y + 1, 5, 1, INK); }
      rect(g, X, Y + 6, W, 1, R[0]);
      for (let r = Y + 10; r < Y + roofH - 2; r += 5) rect(g, X + 1, r, W - 2, 1, R[2]);
      rect(g, X, Y + 6, 1, roofH - 6, INK); rect(g, X + W - 1, Y + 6, 1, roofH - 6, INK);
      // 旗
      rect(g, X + Math.floor(W / 2), Y - 6, 1, 8, INK); rect(g, X + Math.floor(W / 2) + 1, Y - 6, 6, 4, '#e8434f');
    } else {
      // 張り出した軒: 上ほど少しすぼむ
      for (let r = 0; r < roofH; r++) {
        const inset = Math.max(0, Math.round((roofH - r) / 5) - 1), rx = X - 1 + inset, rw = W + 2 - inset * 2;
        const band = (r % 4 === 3) ? R[2] : r < 3 ? R[0] : R[1];
        rect(g, rx, Y + r, rw, 1, band);
        px(g, rx, Y + r, INK); px(g, rx + rw - 1, Y + r, INK);
        if (r % 4 === 1) for (let c = (r % 8 === 1 ? 2 : 6); c < rw - 2; c += 8) px(g, rx + c, Y + r, R[2]);
      }
      rect(g, X + 2, Y, W - 4, 1, INK);
      rect(g, X - 1, Y + roofH - 1, W + 2, 1, INK); rect(g, X, Y + roofH, W, 1, 'rgba(30,20,10,0.5)');
      if (hs.chimney) {
        const cx = X + W - 14; rect(g, cx - 1, Y - 6, 7, 10, INK); rect(g, cx, Y - 5, 5, 8, '#8a5a3a'); rect(g, cx, Y - 5, 5, 1, '#b07a52');
      }
    }
    // 吊り看板: 戸口の右上に金具で下げる
    const sx = doorX + doorW + 3, sy = wy + 1;
    rect(g, sx - 2, sy, 4, 1, INK); rect(g, sx, sy, 1, 3, INK);
    rect(g, sx - 6, sy + 3, 12, 11, INK); rect(g, sx - 5, sy + 4, 10, 9, '#f2e8cc');
    rect(g, sx - 5, sy + 12, 10, 1, '#c8b890');
    signIcon(g, hs.icon, sx - 4, sy + 5);
  }

  // ---------------- 動く部分 ----------------
  const FLAME = ['#fff4b0', '#ffd84a', '#ff9a3a', '#e8434f'];
  function torch(g, P, ox, oy, t, x, y, onTop) {
    const by = onTop ? oy + 6 : oy + 6;
    // 金具
    rect(g, ox + 6, by + 3, 4, 1, INK); rect(g, ox + 7, by + 2, 2, 5, INK); rect(g, ox + 7, by + 2, 1, 4, '#8d93b8');
    rect(g, ox + 6, by, 4, 3, INK); rect(g, ox + 7, by, 2, 2, '#5a3a1a');
    // 炎 (3コマ + 揺らぎ)
    const f = Math.floor(t / 110 + hash(x, y, 1) * 3) % 3, sway = f === 1 ? 1 : f === 2 ? -1 : 0;
    const fx = ox + 7 + (sway > 0 ? 1 : 0), fy = by - 1;
    rect(g, fx - 1, fy - 3, 3, 3, FLAME[2]); px(g, fx, fy - 5 + (f === 0 ? 0 : 1), FLAME[3]);
    rect(g, fx - 1 + (sway < 0 ? 0 : 1), fy - 4, 1, 1, FLAME[2]);
    rect(g, fx, fy - 3, 1, 2, FLAME[1]); px(g, fx, fy - 2, FLAME[0]);
    if (f === 2) px(g, fx + 1, fy - 6, FLAME[1]);
  }
  /** 1フレームぶんの動く部分。x0..x1, y0..y1 はタイル座標 (含む) */
  function drawAnim(g, mi, theme, x0, y0, x1, y1, t, isOpen) {
    const P = THEMES[theme] || THEMES.torch;
    for (let y = Math.max(0, y0); y <= Math.min(mi.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(mi.w - 1, x1); x++) {
      const ch = mi.tiles[y][x], ox = x * T, oy = y * T;
      if (ch === 'T') torch(g, P, ox, oy, t, x, y, !isFace(mi, x, y));
      else if (ch === '~') {
        const ph = Math.floor(t / 260 + x * 2) % 8;
        for (let i = 0; i < 3; i++) { const wx = ox + ((ph * 2 + i * 6) % 14), wy = oy + 4 + i * 4; rect(g, wx, wy, 3, 1, P.water[2]); }
      } else if (ch === '=') {
        // ときどき光る
        const k = Math.floor(t / 90) % 40, s = Math.floor(hash(x, y, 4) * 40);
        if (k === s || k === (s + 1) % 40) {
          const sx = ox + 4 + Math.floor(hash(x, y, 5) * 8), sy = oy + 3 + Math.floor(hash(x, y, 6) * 8);
          px(g, sx, sy, '#ffffff'); if (k === s) { px(g, sx - 1, sy, '#eafaff'); px(g, sx + 1, sy, '#eafaff'); px(g, sx, sy - 1, '#eafaff'); px(g, sx, sy + 1, '#eafaff'); }
        }
      } else if (ch === '>' && !isOpen(ch, x, y)) {
        // 封印 (階の主を倒すまで通れない)
        const a = 0.55 + 0.35 * Math.sin(t / 300);
        g.globalAlpha = a;
        g.fillStyle = '#e8434f';
        rect(g, ox + 3, oy + 3, 10, 1, '#e8434f'); rect(g, ox + 3, oy + 12, 10, 1, '#e8434f');
        rect(g, ox + 3, oy + 3, 1, 10, '#e8434f'); rect(g, ox + 12, oy + 3, 1, 10, '#e8434f');
        for (let i = 0; i < 6; i++) { px(g, ox + 5 + i, oy + 5 + i, '#ff9aa8'); px(g, ox + 10 - i, oy + 5 + i, '#ff9aa8'); }
        g.globalAlpha = 1;
      } else if (theme === 'abyss' && (ch === '.' || ch === ',') && hash(x, y, 77) < 0.05) {
        // 床のルーン (ゆっくり明滅)
        const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t / 700 + x * 1.7 + y));
        g.globalAlpha = a;
        const c = hash(x, y, 78) < 0.5 ? '#5ff0e0' : '#c070ff';
        rect(g, ox + 6, oy + 5, 4, 1, c); rect(g, ox + 7, oy + 4, 2, 7, c); rect(g, ox + 5, oy + 9, 6, 1, c);
        g.globalAlpha = 1;
      }
    }
  }

  /** 光源 (暗い階): 松明と、光るもの */
  function lights(mi) {
    const out = [];
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) if (mi.tiles[y][x] === 'T') out.push({ x: x + 0.5, y: y + 0.9, r: 3.6, flick: true });
    mi.ents.forEach(function (e) {
      if (e.def.t === 'spring') out.push({ x: e.x + 0.5, y: e.y + 0.5, r: 2.2 });
      if (e.def.t === 'altar') out.push({ x: e.x + 0.5, y: e.y + 0.5, r: 1.8 });
      if (e.def.t === 'merchant') out.push({ x: e.x + 0.5, y: e.y + 0.5, r: 2.0, flick: true });
    });
    // 町の家の窓 (夜だけ灯る)
    (mi.def.houses || []).forEach(function (hs) { out.push({ x: hs.x + hs.w / 2, y: hs.y + hs.h * 0.7, r: 2.4, win: true }); });
    return out;
  }

  // ---------------- 置物 (文字列のドット絵) ----------------
  const OBJ_PAL = {
    k: INK, s: 'rgba(8,4,16,0.45)',
    l: '#d08a48', w: '#9a5a2c', W: '#5e3218',                    // 木
    y: '#ffe8a0', g: '#f2c14e', G: '#a8712a',                    // 金
    m: '#c8cce4', M: '#8d93b8', n: '#5a5f8c', N: '#353a62',      // 金属
    r: '#c8c0b0', R: '#968c7c', q: '#665e54', Q: '#433c36',      // 石
    b: '#9fe8ff', B: '#4aa8e8', d: '#2a5cb0', e: '#ffffff',      // 水
    o: '#ff9a3a', O: '#e8434f', p: '#ffd84a',                    // 火
    v: '#e0b0ff', V: '#a060f0', u: '#5a2fa0',                    // 紫の宝珠
    c: '#5fd68a', C: '#23804f', h: '#2e5a3a',                    // 緑
    f: '#f2c6a0', F: '#c48a68',                                   // 肌
    t: '#6a4a8c', T: '#3e2a5e', a: '#8a6ab4'                     // 外套 (村人)
  };
  const OBJ = {
    chest: [
      '................',
      '................',
      '................',
      '....kkkkkkkk....',
      '...kllllllllk...',
      '..klwwwwwwwwWk..',
      '..kgyggggggggk..',
      '..kGwwwwwwwwWk..',
      '..kkkkkykkkkkk..',
      '..kgwwkygkwwGk..',
      '..kgwwwkkwwwGk..',
      '..kgwwwwwwwwGk..',
      '..kgWWWWWWWWGk..',
      '..kkkkkkkkkkkk..',
      '...ssssssssss...',
      '................'
    ],
    chestOpen: [
      '................',
      '....kkkkkkkk....',
      '...kWWWWWWWWk...',
      '..kWkkkkkkkkWk..',
      '..kWkNNNNNNkWk..',
      '..kgkkkkkkkkgk..',
      '..kkWWWWWWWWkk..',
      '..kNNNNNNNNNNk..',
      '..kkkkkkkkkkkk..',
      '..kgwwwwwwwwGk..',
      '..kgwwwwwwwwGk..',
      '..kgwwwwwwwwGk..',
      '..kgWWWWWWWWGk..',
      '..kkkkkkkkkkkk..',
      '...ssssssssss...',
      '................'
    ],
    spring: [
      '................',
      '................',
      '.....kkkkkk.....',
      '...kkrrrrrrkk...',
      '..krrRRRRRRrrk..',
      '.krRkkkkkkkkRrk.',
      '.krkbbebbbbBkrk.',
      '.krkbBbbbebBkrk.',
      '.kRkdBbbbbBdkRk.',
      '.kRrkkkkkkkkrRk.',
      '..kqRRrrrrRRqk..',
      '...kqqqqqqqqk...',
      '...kkQQQQQQkk...',
      '....kkkkkkkk....',
      '...ssssssssss...',
      '................'
    ],
    springDry: [
      '................',
      '................',
      '.....kkkkkk.....',
      '...kkrrrrrrkk...',
      '..krrRRRRRRrrk..',
      '.krRkkkkkkkkRrk.',
      '.krkQQqQQQQQkrk.',
      '.krkQqQQQqQQkrk.',
      '.kRkQQQQqQQQkRk.',
      '.kRrkkkkkkkkrRk.',
      '..kqRRrrkrRRqk..',
      '...kqqqqkqqqk...',
      '...kkQQQQQQkk...',
      '....kkkkkkkk....',
      '...ssssssssss...',
      '................'
    ],
    anvil: [
      '................',
      '................',
      '.....kkkkk......',
      '....koppook.....',
      '..kkkkkkkkkkkkk.',
      '.kmmmmmmmmmmmMk.',
      '.kMMMMMMMMMMMMk.',
      '..kkkNMMMMNkkk..',
      '.....kNMMNk.....',
      '....kNMMMMNk....',
      '..kkkkkkkkkkkk..',
      '..kwllllllllWk..',
      '..kWwwwwwwwwWk..',
      '...kkkkkkkkkk...',
      '..ssssssssssss..',
      '................'
    ],
    altar: [
      '................',
      '......kkkk......',
      '.....kvVVuk.....',
      '.....kVvVuk.....',
      '......kuuk......',
      '...kkkkkkkkkk...',
      '..krrrrrrrrrRk..',
      '..kRRRRRRRRRRk..',
      '..kkqrkkkkrqkk..',
      '...kqrk..kqrk...',
      '...kqRk..kqRk...',
      '...kqRk..kqRk...',
      '..kqqRRkkqqRRk..',
      '..kkkkkkkkkkkk..',
      '..ssssssssssss..',
      '................'
    ],
    switchOff: [
      '................',
      '................',
      '...kk...........',
      '..kOOk..........',
      '..kOOk..........',
      '...kMk..........',
      '....kMk.........',
      '.....kMk........',
      '......kMk.......',
      '....kkkkkkkk....',
      '...kmmmmmmmMk...',
      '...kMNNNNNNMk...',
      '...kMNOOOONMk...',
      '...kkkkkkkkkk...',
      '..ssssssssssss..',
      '................'
    ],
    switchOn: [
      '................',
      '................',
      '...........kk...',
      '..........kcck..',
      '..........kcck..',
      '..........kMk...',
      '.........kMk....',
      '........kMk.....',
      '.......kMk......',
      '....kkkkkkkk....',
      '...kmmmmmmmMk...',
      '...kMNNNNNNMk...',
      '...kMNccccNMk...',
      '...kkkkkkkkkk...',
      '..ssssssssssss..',
      '................'
    ],
    sign: [
      '................',
      '................',
      '..kkkkkkkkkkkk..',
      '.kllllllllllllk.',
      '.klWWWwWWWwWWwk.',
      '.klwwwwwwwwwwWk.',
      '.klWWwWWWWwWWwk.',
      '.kwwwwwwwwwwwWk.',
      '..kkkkkkkkkkkk..',
      '......kwWk......',
      '......kwWk......',
      '......kwWk......',
      '......kwWk......',
      '.....kkwWkk.....',
      '....ssssssss....',
      '................'
    ],
    merchant: [
      '................',
      '.....kkkkk......',
      '....kcccccks....',
      '...kcCCCCCck....',
      '...kCkffffCkkk..',
      '...kCfkffkCkWwk.',
      '...kCffffffkwlwk',
      '..kccCffffCkwwWk',
      '..kcCkkkkCCkwlwk',
      '..kcCCgCCCCkwwWk',
      '..kfcCCCCCCkWWWk',
      '..kkcCCCCCCkkkk.',
      '...kcCCCCCCk....',
      '...kkWWkWWkk....',
      '...ssssssssss...',
      '................'
    ],
    npc: [
      '................',
      '.....kkkkk......',
      '....kRRRRRk.....',
      '...kRRQQQRRk....',
      '...kQkffffQk....',
      '...kQfkffkfk....',
      '....kffffFk.....',
      '...kkFffFFkk....',
      '..ktaTTTTTatk...',
      '..ktaaTTTaatk...',
      '..kftaaTaatfk...',
      '..kktaaTaatkk...',
      '...ktaaTaatk....',
      '...kkWWkWWkk....',
      '...ssssssssss...',
      '................'
    ]
  };
  OBJ.item = ['................', '................', '................', '................', '.....kkkkkk.....', '....klllllWk....', '....kleeeelk....', '....klyyyylk....', '....kleeeelk....',
    '....klyyyylk....', '....kllllllk....', '.....kkkkkk.....', '................', '....ssssssss....', '................', '................'];
  // 町の人の色違い (外套 t/T/a・帽子 R/Q の色を変える)
  const LOOKS = {
    inn: { t: '#c06048', T: '#7a3024', a: '#e89070', R: '#f2c14e', Q: '#a8712a' },
    shop: { t: '#3a8a5a', T: '#1e5a36', a: '#6cc08a', R: '#5e3218', Q: '#3a1e0e' },
    smith: { t: '#5a5f8c', T: '#353a62', a: '#8d93b8', R: '#2a2a2a', Q: '#151515' },
    synth: { t: '#8a50d8', T: '#44208a', a: '#c8a0ff', R: '#5fd68a', Q: '#23804f' },
    tavern: { t: '#9a5a2c', T: '#5e3218', a: '#d08a48', R: '#e8434f', Q: '#86202e' },
    guild: { t: '#2a5cb0', T: '#1d2e5a', a: '#4aa8e8', R: '#f2c14e', Q: '#a8712a' },
    arena: { t: '#86202e', T: '#4a1018', a: '#d8404a', R: '#c8cce4', Q: '#8d93b8' },
    library: { t: '#2e5a3a', T: '#1a3a22', a: '#5f9a6a', R: '#e8e4d8', Q: '#a09cb0' },
    master: { t: '#e8e4d8', T: '#a09cb0', a: '#ffffff', R: '#3a3a3a', Q: '#1a1a1a' },
    elder: { t: '#6a4a8c', T: '#3e2a5e', a: '#8a6ab4', R: '#e8e4d8', Q: '#c8c0b0' },
    scholar: { t: '#8a6a3a', T: '#5a4020', a: '#c8a060', R: '#5a5f8c', Q: '#353a62' },
    villager: { t: '#5a8ab4', T: '#2e5a80', a: '#8ac0e8', R: '#9a5a2c', Q: '#5e3218' }
  };
  const objCache = {};
  function obj(kind, on, look) {
    if (kind === 'npc' && look && LOOKS[look]) {
      const k = 'npc:' + look;
      return objCache[k] || (objCache[k] = PX.sprite(OBJ.npc, Object.assign({}, OBJ_PAL, LOOKS[look])));
    }
    const name = kind === 'chest' ? (on ? 'chestOpen' : 'chest') : kind === 'spring' ? (on ? 'springDry' : 'spring')
      : kind === 'switch' ? (on ? 'switchOn' : 'switchOff') : kind;
    if (!OBJ[name]) return null;
    const key = name + (kind === 'anvil' || kind === 'altar' ? (on ? ':used' : '') : '');
    if (objCache[key]) return objCache[key];
    let pal = OBJ_PAL;
    if (on && kind === 'anvil') pal = Object.assign({}, OBJ_PAL, { o: '#5a5f8c', p: '#8d93b8' });
    if (on && kind === 'altar') pal = Object.assign({}, OBJ_PAL, { v: '#8a8494', V: '#5a5464', u: '#3a3444' });
    return (objCache[key] = PX.sprite(OBJ[name], pal));
  }

  // ---------------- 主人公 (4方向 × 立ち/歩き2コマ、属性で色違い) ----------------
  // 上半分 (頭と胴: 13行) と脚 (3行: 立ち・歩きA・歩きB) に分けて組み合わせる
  const HERO = {
    down: {
      body: [
        '................',
        '.....kkkkkk.....',
        '....kjjhhhhk....',
        '...kjhhhhhhHk...',
        '...khHhhhHhHk...',
        '...kHsHssHsHk...',
        '...kHsessesHk...',
        '...kSsessesSk...',
        '....kSssssSk....',
        '...kaaaaaaaAk...',
        '..kckclcccCkCk..',
        '..ksklcccCCksk..',
        '...kbbbybbbBk...'
      ],
      legs: [
        ['...klcccccCCk...', '....kpPkkpPk....', '....kbbkkbbk....'],
        ['...klcccccCCk...', '....kpPkkpk.....', '....kbbk.kk.....'],
        ['...klcccccCCk...', '.....kpkkpPk....', '.....kk.kbbk....']
      ]
    },
    up: {
      body: [
        '................',
        '.....kkkkkk.....',
        '....kjjhhhhk....',
        '...kjhhhhhhHk...',
        '...khhhhhhhHk...',
        '...khhhhhhHHk...',
        '...kHhhhhhHHk...',
        '...kHHhhhHHHk...',
        '....kHHHHHHk....',
        '...kaaaaaaaAk...',
        '..kckcaAccCkCk..',
        '..ksklcaAcCCksk.',
        '...kbbbbbbbBk...'
      ],
      legs: [
        ['...klcccccCCk...', '....kpPkkpPk....', '....kbbkkbbk....'],
        ['...klcccccCCk...', '....kpPkkpk.....', '....kbbk.kk.....'],
        ['...klcccccCCk...', '.....kpkkpPk....', '.....kk.kbbk....']
      ]
    },
    right: {
      body: [
        '................',
        '.....kkkkkk.....',
        '....kjjhhhhk....',
        '...kjhhhhhhhk...',
        '...khhhhhhhhHk..',
        '...kHhhhhHhhhk..',
        '...kHHhhhsHsk...',
        '...kHHhhsssek...',
        '....kHHssssek...',
        '.....kkSsssk....',
        '..kakaaaaaaAk...',
        '..kAkclccccsk...',
        '....kbbbbybk....'
      ],
      legs: [
        ['....klccccCk....', '.....kpPpk......', '.....kbbbk......'],
        ['....klccccCk....', '...kpk.kPpk.....', '...kbk..kbbk....'],
        ['....klccccCk....', '.....kpPk.......', '.....kbbk.......']
      ]
    }
  };
  // 属性ごとの色: c 本体 / C 影 / l 光 / a 上着 / A 上着の影
  const HERO_EL = {
    fire: { c: '#d8404a', C: '#86202e', l: '#ff8a70', a: '#f2c14e', A: '#a8712a' },
    ice: { c: '#3e8ee0', C: '#1d4c9a', l: '#9edcff', a: '#f2efe6', A: '#a09cb0' },
    storm: { c: '#e8b830', C: '#9a6a18', l: '#fff0a0', a: '#3a9a7a', A: '#1e5a46' },
    shadow: { c: '#8a50d8', C: '#44208a', l: '#c8a0ff', a: '#c8cce4', A: '#6a6e94' }
  };
  const HERO_BASE = {
    k: INK, j: '#a07a5a', h: '#6a4630', H: '#3e2618',      // 髪 (栗色)
    s: '#f6cfa8', S: '#c88e6c', e: '#1a1430',
    b: '#5a3a24', y: '#f2c14e', p: '#3e3a5a', P: '#26223a'
  };
  const heroCache = {};
  function hero(el, dir, frame) {
    const key = el + dir + frame;
    if (heroCache[key]) return heroCache[key];
    const set = dir === 0 ? HERO.up : dir === 2 ? HERO.down : HERO.right;
    const rows = set.body.concat(set.legs[frame || 0]);
    const pal = Object.assign({}, HERO_BASE, HERO_EL[el] || HERO_EL.fire);
    return (heroCache[key] = PX.sprite(rows, pal, { flip: dir === 3 }));
  }

  // ---------------- 小さな演出 ----------------
  const FX = {
    alert: [
      '..kkkkkkk..',
      '.keeeeeeek.',
      'keeeOOeeeek',
      'keeeOOeeeek',
      'keeeOOeeeek',
      'keeeOOeeeek',
      'keeeeeeeeek',
      'keeeOOeeeek',
      '.keeeeeeek.',
      '..kkeekkk..',
      '...kek.....',
      '...kk......'
    ],
    what: [
      '..kkkkkkk..',
      '.keeeeeeek.',
      'keeeddeeeek',
      'keeddeddeek',
      'keeeeeddeek',
      'keeeeddeeek',
      'keeeddeeeek',
      'keeeeeeeeek',
      'keeeddeeeek',
      '.keeeeeeek.',
      '..kkeekkk..',
      '...kk......'
    ],
    zz: [
      '.....eeee',
      '.......e.',
      '......e..',
      '.....eeee',
      'eee......',
      '..e......',
      '.e.......',
      'eee......'
    ]
  };
  const FX_PAL = { k: INK, e: '#ffffff', O: '#e8434f', d: '#2a3a9c' };
  const SPARK = [
    ['.....', '..e..', '.eye.', '..e..', '.....'],
    ['..e..', '..y..', 'eyyye', '..y..', '..e..'],
    ['e...e', '.e.e.', '..y..', '.e.e.', 'e...e'],
    ['.....', '.e.e.', '.....', '.e.e.', '.....']
  ];
  const fxCache = {};
  /** 透明でない画素のまわりに 1px の縁取りを足す */
  function outlined(src) {
    const c = canvas(src.width + 2, src.height + 2), g = c.getContext('2d');
    [[0, 1], [2, 1], [1, 0], [1, 2]].forEach(function (d) { g.drawImage(src, d[0], d[1]); });
    g.globalCompositeOperation = 'source-in'; rect(g, 0, 0, c.width, c.height, INK);
    g.globalCompositeOperation = 'source-over'; g.drawImage(src, 1, 1);
    return c;
  }
  function fx(name, frame) {
    const key = name + (frame || 0);
    if (fxCache[key]) return fxCache[key];
    if (name === 'sparkle') return (fxCache[key] = PX.sprite(SPARK[(frame || 0) % 4], { e: '#ffffff', y: '#ffe8a0' }));
    const sp = PX.sprite(FX[name], FX_PAL);
    return (fxCache[key] = name === 'zz' ? outlined(sp) : sp);
  }

  /** 敵の向きを示す矢印 (dir 0上 1右 2下 3左)。alert=true で赤 */
  const ARROW_UP = ['...e...', '..eee..', '.eeeee.'];
  const ARROW_RIGHT = ['e..', 'ee.', 'eee', 'ee.', 'e..'];
  function arrow(dir, alert) {
    const key = 'arrow' + dir + (alert ? 'a' : '');
    if (fxCache[key]) return fxCache[key];
    const rows = dir === 0 ? ARROW_UP : dir === 2 ? ARROW_UP.slice().reverse() : ARROW_RIGHT;
    const sp = PX.sprite(rows, { e: alert ? '#ff5a64' : '#fff4d8' }, { flip: dir === 3 });
    return (fxCache[key] = outlined(sp));
  }

  PX.Tiles = {
    T: T, THEMES: THEMES,
    buildLayer: buildLayer, drawAnim: drawAnim, lights: lights,
    obj: obj, hero: hero, fx: fx, arrow: arrow,
    isFace: isFace, isWall: isWall,
    // テスト・確認用 (文字列ドット絵の一覧)
    _sprites: { OBJ: OBJ, HERO: HERO, FX: FX }
  };
})(globalThis.G);
