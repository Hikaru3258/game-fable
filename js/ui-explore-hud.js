/* ui-explore-hud.js — 探索画面の上に重ねる部品: ウィンドウ枠、ドット文字、メッセージ (1文字ずつ)、
   状態ウィンドウ、階の名前の帯、自動マッピング、コマンドウィンドウ (デッキ / レリック / 図鑑 / 設定 / タイトルへ)。
   描画はすべて UI 用の canvas (低解像度・整数倍) に行う。メニューだけは押しやすさと読み上げのため DOM。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, PX = G.PX, PAL = PX.PAL;
  const Hud = UI.ExHud = {};

  // ---------------- 定数 ----------------
  const CHAR_MS = 28;            // 1文字の表示間隔
  const LINES_PER_PAGE = 3;
  const BANNER_MS = 2000;
  // PX.text と同じ書体 (途中までの幅を測るのに使う)
  const FONT_STACK = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Yu Gothic","Meiryo","Noto Sans JP",sans-serif';
  const NO_HEAD = '、。，．・：；？！ー…‥」』）】〉》〕’”ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ';
  const measureCtx = document.createElement('canvas').getContext('2d');

  Hud.fontSize = function (uiS) { return uiS >= 2 ? 15 : 14; };

  function measure(str, size, bold) {
    measureCtx.font = (bold ? 'bold ' : '') + size + 'px ' + FONT_STACK;
    return measureCtx.measureText(str).width;
  }
  /** 1行を幅に収まるように折り返す (句読点・閉じ括弧は行頭に来ないように前の行へ) */
  function wrap(line, maxW, size) {
    const out = [];
    let cur = '';
    for (const ch of line) {
      if (cur && measure(cur + ch, size) > maxW && NO_HEAD.indexOf(ch) < 0) { out.push(cur); cur = ch; }
      else cur += ch;
    }
    if (cur || !out.length) out.push(cur);
    return out;
  }

  function txt(str, size, color, bold) {
    return PX.text(str, { size: size, color: color || PAL.white, shadow: PAL.winShade, bold: !!bold });
  }
  Hud.txt = txt;

  // ---------------- ウィンドウ枠 (青のグラデーション + 白縁 + 角の金鋲) ----------------
  const BANDS = 6;
  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
    const gg = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
    const bb = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
    return 'rgb(' + r + ',' + gg + ',' + bb + ')';
  }
  const BAND_COLS = [];
  for (let i = 0; i < BANDS; i++) BAND_COLS.push(mix(PAL.winTop, PAL.winBot, i / (BANDS - 1)));

  /** 16bit 風のウィンドウ。x,y,w,h は UI canvas の画素 */
  Hud.win = function (g, x, y, w, hh, o) {
    o = o || {};
    x = Math.round(x); y = Math.round(y); w = Math.round(w); hh = Math.round(hh);
    // 影
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 2, y + 2, w, hh);
    // 外の黒縁 (角は1px欠く)
    g.fillStyle = PAL.ink;
    g.fillRect(x + 1, y, w - 2, hh); g.fillRect(x, y + 1, w, hh - 2);
    // 白縁 2px
    g.fillStyle = o.edge || PAL.winEdge;
    g.fillRect(x + 2, y + 1, w - 4, hh - 2); g.fillRect(x + 1, y + 2, w - 2, hh - 4);
    // 内側の影 1px
    g.fillStyle = PAL.winShade;
    g.fillRect(x + 3, y + 3, w - 6, hh - 6);
    // 帯状のグラデーション
    const ix = x + 4, iy = y + 4, iw = w - 8, ih = hh - 8;
    for (let i = 0; i < BANDS; i++) {
      const by = iy + Math.floor(ih * i / BANDS), bh = Math.floor(ih * (i + 1) / BANDS) - Math.floor(ih * i / BANDS);
      g.fillStyle = BAND_COLS[i]; g.fillRect(ix, by, iw, bh);
    }
    g.globalAlpha = o.alpha == null ? 1 : o.alpha;
    // 上辺のつや
    g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(ix, iy, iw, 1);
    g.globalAlpha = 1;
    // 角の金鋲 (この作品のウィンドウの目印)
    g.fillStyle = PAL.gold;
    [[x + 1, y + 1], [x + w - 3, y + 1], [x + 1, y + hh - 3], [x + w - 3, y + hh - 3]].forEach(function (p) { g.fillRect(p[0], p[1], 2, 2); });
    g.fillStyle = PAL.goldDk;
    [[x + 2, y + 2], [x + w - 2, y + 2], [x + 2, y + hh - 2], [x + w - 2, y + hh - 2]].forEach(function (p) { g.fillRect(p[0], p[1], 1, 1); });
  };

  // ---------------- 小さなアイコン ----------------
  const ICON_PAL = { k: PAL.ink, r: PAL.red, R: PAL.redDk, w: '#ffd0d4', g: PAL.gold, G: PAL.goldDk, y: '#fff2b0', m: '#c8cce4', M: '#8d93b8' };
  const ICONS = {
    heart: ['.kk.kk.', 'krwkrrk', 'krrrrRk', 'krrrrRk', '.krrRk.', '..kRk..', '...k...'],
    coin: ['.kkkkk.', 'kyggggk', 'kgyGGgk', 'kgyGggk', 'kgGGGgk', 'kGggGGk', '.kkkkk.'],
    key: ['.kkk...', 'kyggk..', 'kg.gk..', 'kgggkkk', '.kkggggk', '...kgkgk', '....k.k.']
  };
  const iconCache = {};
  function icon(name) {
    if (!iconCache[name]) {
      const rows = ICONS[name], w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
      iconCache[name] = PX.sprite(rows.map(function (r) { return (r + '........').slice(0, w); }), ICON_PAL);
    }
    return iconCache[name];
  }

  // ---------------- 状態ウィンドウ ----------------
  const LOW_HP = 0.3;
  Hud.drawStatus = function (g, run, uiS, now) {
    const fs = Hud.fontSize(uiS), map = G.MAPS[run.world.map];
    const name = map.name.split('　');
    const floorTxt = txt(name[0], fs, PAL.gold), subTxt = name[1] ? txt(name[1], fs - 2 < 11 ? 11 : fs - 2, PAL.mist) : null;
    const hpTxt = txt(run.hp + '/' + run.maxHp, fs, run.hp <= run.maxHp * LOW_HP ? '#ff9aa0' : PAL.white);
    const goldTxt = txt(String(run.gold), fs, PAL.white), keyTxt = txt('×' + run.world.keys, fs, PAL.white), lvTxt = txt('Lv' + (run.lv || 1) + ' ' + G.dayOf(run) + '日目' + G.timeName(run), fs, G.isNight(run) ? '#9fb4ff' : PAL.gold);
    const pad = 7, lh = fs + 4, barW = 52;
    const w = Math.max(floorTxt.width + (subTxt ? subTxt.width + 6 : 0), 10 + barW + 6 + hpTxt.width, 10 + goldTxt.width + 18 + keyTxt.width + 10 + lvTxt.width) + pad * 2 + 2;
    const hh = pad * 2 + lh * 3 - 2;
    const x = 4, y = 4;
    Hud.win(g, x, y, w, hh);
    let cy = y + pad;
    g.drawImage(floorTxt, x + pad, cy);
    if (subTxt) g.drawImage(subTxt, x + pad + floorTxt.width + 6, cy + 1);
    cy += lh;
    // HP: ハートとバー
    g.drawImage(icon('heart'), x + pad, cy + Math.round((fs - 7) / 2) + 1);
    const bx = x + pad + 10, by = cy + Math.round(fs / 2) - 1, ratio = Math.max(0, Math.min(1, run.hp / run.maxHp));
    g.fillStyle = PAL.ink; g.fillRect(bx - 1, by - 1, barW + 2, 6);
    g.fillStyle = PAL.redDk; g.fillRect(bx, by, barW, 4);
    const low = ratio <= LOW_HP, blink = low && Math.floor(now / 300) % 2;
    g.fillStyle = blink ? '#ff9aa0' : low ? PAL.red : PAL.heal; g.fillRect(bx, by, Math.round(barW * ratio), 4);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(bx, by, Math.round(barW * ratio), 1);
    g.drawImage(hpTxt, bx + barW + 6, cy);
    cy += lh;
    g.drawImage(icon('coin'), x + pad, cy + Math.round((fs - 7) / 2) + 1);
    g.drawImage(goldTxt, x + pad + 10, cy);
    const kx = x + pad + 10 + goldTxt.width + 10;
    g.drawImage(icon('key'), kx, cy + Math.round((fs - 7) / 2) + 1);
    g.drawImage(keyTxt, kx + 9, cy);
    g.drawImage(lvTxt, kx + 9 + keyTxt.width + 10, cy);
    return { w: w + 4, h: hh + 4 };
  };

  // ---------------- メッセージ (1文字ずつ。決定で全文 → 次へ) ----------------
  /** 表示する文章を用意する。maxW は折り返し幅 (UI 画素) */
  Hud.makeMsg = function (m, maxW, uiS, now) {
    const fs = Hud.fontSize(uiS), lines = [];
    (m.lines || []).forEach(function (l) { wrap(String(l), maxW, fs).forEach(function (x) { lines.push(x); }); });
    const pages = [];
    for (let i = 0; i < lines.length; i += LINES_PER_PAGE) pages.push(lines.slice(i, i + LINES_PER_PAGE));
    if (!pages.length) pages.push(['']);
    return { who: m.who || '', pages: pages, page: 0, t0: now, fs: fs, maxW: maxW };
  };
  function pageLen(page) { return page.reduce(function (s, l) { return s + Array.from(l).length; }, 0); }
  Hud.msgFull = function (msg, now) { return (now - msg.t0) / CHAR_MS >= pageLen(msg.pages[msg.page]); };
  /** 決定ボタン: 途中なら全文、全文なら次のページ。閉じるべきとき true */
  Hud.msgAdvance = function (msg, now) {
    if (!Hud.msgFull(msg, now)) { msg.t0 = -1e9; return false; }
    if (msg.page < msg.pages.length - 1) { msg.page++; msg.t0 = now; return false; }
    return true;
  };
  Hud.msgBox = function (uw, uh, uiS) {
    const fs = Hud.fontSize(uiS), w = Math.min(uw - 8, 520), hh = 16 + LINES_PER_PAGE * (fs + 5);
    return { x: Math.round((uw - w) / 2), y: uh - hh - 4, w: w, h: hh, textW: w - 28 };
  };
  Hud.drawMsg = function (g, msg, uw, uh, uiS, now) {
    const box = Hud.msgBox(uw, uh, uiS), fs = msg.fs, lh = fs + 5;
    if (msg.who) {
      const wt = txt(msg.who, fs, PAL.gold, true);
      Hud.win(g, box.x + 6, box.y - lh - 8, wt.width + 18, lh + 10);
      g.drawImage(wt, box.x + 15, box.y - lh - 3);
    }
    Hud.win(g, box.x, box.y, box.w, box.h);
    let left = Math.floor((now - msg.t0) / CHAR_MS);
    const page = msg.pages[msg.page];
    page.forEach(function (line, i) {
      if (left <= 0) return;
      const chars = Array.from(line), n = Math.min(chars.length, left);
      left -= chars.length;
      const full = txt(line, fs, PAL.white);
      const x = box.x + 12, y = box.y + 8 + i * lh;
      if (n >= chars.length) { g.drawImage(full, x, y); return; }
      const cw = Math.min(full.width, Math.ceil(measure(chars.slice(0, n).join(''), fs)) + 1);
      if (cw > 0) g.drawImage(full, 0, 0, cw, full.height, x, y, cw, full.height);
    });
    // 全文が出たら ▼ (点滅)
    if (Hud.msgFull(msg, now) && Math.floor(now / 320) % 2 === 0) {
      const cx = box.x + box.w - 16, cy = box.y + box.h - 11;
      g.fillStyle = PAL.ink; g.fillRect(cx - 1, cy - 1, 9, 2); g.fillRect(cx, cy + 1, 7, 2); g.fillRect(cx + 1, cy + 3, 5, 2); g.fillRect(cx + 2, cy + 5, 3, 1);
      g.fillStyle = PAL.white; g.fillRect(cx, cy, 7, 1); g.fillRect(cx + 1, cy + 1, 5, 1); g.fillRect(cx + 2, cy + 2, 3, 1); g.fillRect(cx + 3, cy + 3, 1, 1);
    }
  };

  // ---------------- 階の名前の帯 ----------------
  Hud.drawBanner = function (g, text, uw, uh, uiS, t) {
    if (t < 0 || t > BANNER_MS) return;
    const fs = Hud.fontSize(uiS) + 3;
    const tt = txt(text, fs, PAL.white, true);
    const a = t < 220 ? t / 220 : t > BANNER_MS - 400 ? (BANNER_MS - t) / 400 : 1;
    const w = tt.width + 40, hh = fs + 18, x = Math.round((uw - w) / 2), y = Math.round(uh * 0.3);
    g.globalAlpha = Math.max(0, a);
    // 横に伸びる帯 (中央から開く)
    const open = Math.min(1, t / 180), bw = Math.round(w * open);
    g.fillStyle = 'rgba(8,10,40,0.82)'; g.fillRect(Math.round((uw - bw) / 2), y, bw, hh);
    g.fillStyle = PAL.gold; g.fillRect(Math.round((uw - bw) / 2), y, bw, 1); g.fillRect(Math.round((uw - bw) / 2), y + hh - 1, bw, 1);
    g.fillStyle = PAL.goldDk; g.fillRect(Math.round((uw - bw) / 2), y + 2, bw, 1); g.fillRect(Math.round((uw - bw) / 2), y + hh - 3, bw, 1);
    if (open >= 1) g.drawImage(tt, x + 20, y + 9);
    g.globalAlpha = 1;
  };
  Hud.BANNER_MS = BANNER_MS;

  // ---------------- 自動マッピング ----------------
  const MAPCOL = {
    floor: '#5a74dc', ice: '#9fe0ff', water: '#1c2c6a', wall: '#1a2050', edge: '#d8e0ff', door: '#f2c14e', gate: '#ff9a3a',
    stairs: '#ff6b3d', chest: '#f2c14e', spring: '#6cd4ff', shop: '#5fd68a', other: '#e8e4d8'
  };
  const OBS_COL = { '%': '#3a8a3a', '^': '#24489a', '!': '#ffd84a', '?': '#8a50d8' };
  /** seen: Uint8Array (w*h)。isOpen(ch,x,y) で扉・門の開閉 */
  Hud.drawMap = function (g, run, mi, seen, isOpen, uw, uh, uiS, now) {
    g.fillStyle = 'rgba(4,6,22,0.78)'; g.fillRect(0, 0, uw, uh);
    const fs = Hud.fontSize(uiS);
    const title = txt('地図　' + G.MAPS[mi.id].name, fs, PAL.gold, true);
    const cs = Math.max(2, Math.floor(Math.min((uw - 24) / mi.w, (uh - fs * 2 - 40) / mi.h)));
    const mw = cs * mi.w, mh = cs * mi.h, ox = Math.round((uw - mw) / 2), oy = Math.round((uh - mh) / 2) + 6;
    g.drawImage(title, Math.round((uw - title.width) / 2), Math.max(4, oy - fs - 12));
    const S = G.worldState(run);
    // 階の外枠 (未踏の所も含めた広さが分かるように)
    g.fillStyle = 'rgba(90,110,200,0.12)'; g.fillRect(ox - 2, oy - 2, mw + 4, mh + 4);
    g.fillStyle = 'rgba(160,180,255,0.35)';
    g.fillRect(ox - 3, oy - 3, mw + 6, 1); g.fillRect(ox - 3, oy + mh + 2, mw + 6, 1);
    g.fillRect(ox - 3, oy - 3, 1, mh + 6); g.fillRect(ox + mw + 2, oy - 3, 1, mh + 6);
    const solid = function (ch, x, y) { return ch === '#' || ch === 'T' || ch === 'o' || ch === 'H' || (ch === '*' && !isOpen(ch, x, y)); };
    for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) {
      if (!seen[y * mi.w + x]) continue;
      const ch = mi.tiles[y][x], px = ox + x * cs, py = oy + y * cs;
      if (solid(ch, x, y)) {
        // 壁: 暗く塗り、見えている床に接する辺だけ明るい線 (部屋の形が分かる)
        g.fillStyle = MAPCOL.wall; g.fillRect(px, py, cs, cs);
        g.fillStyle = MAPCOL.edge;
        const open = function (nx, ny) { return nx >= 0 && ny >= 0 && nx < mi.w && ny < mi.h && seen[ny * mi.w + nx] && !solid(mi.tiles[ny][nx], nx, ny); };
        if (open(x, y - 1)) g.fillRect(px, py, cs, 1);
        if (open(x, y + 1)) g.fillRect(px, py + cs - 1, cs, 1);
        if (open(x - 1, y)) g.fillRect(px, py, 1, cs);
        if (open(x + 1, y)) g.fillRect(px + cs - 1, py, 1, cs);
        continue;
      }
      let col;
      if (ch === '~') col = MAPCOL.water;
      else if (ch === '=') col = MAPCOL.ice;
      else if (ch === '+') col = isOpen(ch, x, y) ? MAPCOL.floor : MAPCOL.door;
      else if (ch === 'G') col = isOpen(ch, x, y) ? MAPCOL.floor : MAPCOL.gate;
      else if (ch === '>' || ch === '<') col = MAPCOL.stairs;
      else if (OBS_COL[ch] && !isOpen(ch, x, y)) col = OBS_COL[ch];
      else col = MAPCOL.floor;
      g.fillStyle = col; g.fillRect(px, py, cs, cs);
    }
    // 置物
    mi.ents.forEach(function (e) {
      if (!seen[e.y * mi.w + e.x]) return;
      const t = e.def.t, used = !!S.used[e.key];
      const col = t === 'chest' ? (used ? null : MAPCOL.chest) : t === 'spring' ? MAPCOL.spring : t === 'merchant' ? MAPCOL.shop
        : (t === 'anvil' || t === 'altar') && !used ? MAPCOL.other : null;
      if (!col) return;
      const s = Math.max(2, cs - 2);
      g.fillStyle = PAL.ink; g.fillRect(ox + e.x * cs, oy + e.y * cs, cs, cs);
      g.fillStyle = col; g.fillRect(ox + e.x * cs + Math.floor((cs - s) / 2), oy + e.y * cs + Math.floor((cs - s) / 2), s, s);
    });
    // 宝の地図: 隠し部屋の場所に × 印
    if (run.flags && run.flags.tmap) {
      for (let y = 0; y < mi.h; y++) for (let x = 0; x < mi.w; x++) {
        if (mi.tiles[y][x] !== '*' || isOpen('*', x, y)) continue;
        const px = ox + x * cs, py = oy + y * cs;
        g.fillStyle = PAL.gold;
        for (let i = 0; i < cs; i++) { g.fillRect(px + i, py + i, 1, 1); g.fillRect(px + cs - 1 - i, py + i, 1, 1); }
      }
    }
    // 現在地 (点滅)
    const w = run.world;
    if (Math.floor(now / 260) % 2 === 0) {
      g.fillStyle = PAL.ink; g.fillRect(ox + w.x * cs - 1, oy + w.y * cs - 1, cs + 2, cs + 2);
      g.fillStyle = PAL.white; g.fillRect(ox + w.x * cs, oy + w.y * cs, cs, cs);
      g.fillStyle = PAL.red;
      const c = Math.floor(cs / 2), dx = G.DX[w.dir], dy = G.DY[w.dir];
      g.fillRect(ox + w.x * cs + c + dx * c - (dx ? 0 : 1) - (dx > 0 ? 1 : 0), oy + w.y * cs + c + dy * c - (dy ? 0 : 1) - (dy > 0 ? 1 : 0), dx ? 1 : 2, dy ? 1 : 2);
    }
    const hint = txt('M / Bボタンで閉じる', fs - 1 < 11 ? 11 : fs - 1, PAL.mist);
    g.drawImage(hint, Math.round((uw - hint.width) / 2), Math.min(uh - hint.height - 4, oy + mh + 8));
  };

  // ---------------- コマンドウィンドウ (DOM) ----------------
  function relicsDialog(run) {
    const body = run.relics.length ? h('ul', { class: 'ex-list' }, run.relics.map(function (id) {
      const r = G.RELICS[id];
      return h('li', { class: 'ex-list-row' }, h('span', { class: 'ex-list-ico' }, G.Icons.relic(id)),
        h('div', null, h('b', { text: r.name }), h('p', { text: r.desc })));
    })) : h('p', { text: 'レリックは持っていない。' });
    UI.modal({ title: 'レリック（' + run.relics.length + '）', body: body });
  }
  /** 図鑑: 判明した相性だけを見せる (未判明は ？) */
  function affRow(label, list, known, cls) {
    const shown = list.filter(function (el) { return known.indexOf(el) >= 0; });
    const hidden = list.length - shown.length;
    return h('div', { class: 'ex-aff ' + cls },
      h('span', { class: 'ex-aff-label', text: label }),
      shown.map(function (el) {
        return h('span', { class: 'ex-aff-el', style: { color: 'var(--el-' + el + ')' }, title: G.ELEMENTS[el].name }, G.Icons.element(el), h('span', { text: G.ELEMENTS[el].name }));
      }),
      hidden > 0 ? h('span', { class: 'ex-aff-q', text: '？' }) : null,
      !list.length ? h('span', { class: 'ex-aff-none', text: 'なし' }) : null);
  }
  function questDialog(run) {
    const qs = (run.quests || []).slice().reverse();
    const body = qs.length ? h('ul', { class: 'ex-list' }, qs.map(function (q) {
      return h('li', { class: 'ex-list-row' }, h('div', null,
        h('b', { text: (q.done ? '【達成】' : '') + G.questText(q) }),
        h('p', { text: G.MAPS[q.map].name.split('　')[0] + '　進み具合 ' + Math.min(q.prog, q.n) + ' / ' + q.n + '　報酬：' + G.questRewardText(q) })));
    })) : h('p', { text: 'まだ依頼はない。' });
    UI.modal({ title: '討伐依頼', body: body, wide: true });
  }
  function bestiaryDialog(run) {
    const ids = Object.keys(run.bestiary || {}).filter(function (id) { return G.ENEMIES[id]; });
    const body = ids.length ? h('ul', { class: 'ex-list' }, ids.map(function (id) {
      const d = G.ENEMIES[id], known = run.bestiary[id] || [];
      const allKnown = d.weak.concat(d.res).every(function (el) { return known.indexOf(el) >= 0; });
      return h('li', { class: 'ex-list-row' },
        h('span', { class: 'ex-list-ico ex-list-ico--enemy' }, G.Icons.enemy(id)),
        h('div', null,
          h('b', { text: d.name + (d.weak.length + d.res.length && allKnown ? '　★' : '') }),
          affRow('弱点', d.weak, known, 'is-weak'),
          affRow('耐性', d.res, known, 'is-res')));
    })) : h('p', { text: 'まだ記録がない。属性のカードで攻撃すると、相性がここに記録される。' });
    UI.modal({ title: '魔物図鑑（' + ids.length + '）', body: body, wide: true });
  }

  const MENU = [
    { id: 'deck', label: 'デッキ', run: function () { UI.Deck.openDeck(); } },
    { id: 'equip', label: '装備', run: function () { UI.Deck.openEquip(); } },
    { id: 'status', label: 'ステータス', run: function () { UI.Deck.openGrowth(); } },
    { id: 'quest', label: '依頼', run: questDialog },
    { id: 'book', label: '図鑑', run: function () { UI.Deck.openLibrary(); } },
    { id: 'save', label: 'セーブ', run: function () { UI.Deck.openSave(); } },
    { id: 'settings', label: '設定', run: function () { UI.Dialogs.settings(); } },
    { id: 'title', label: 'タイトルへ', run: function () {
      UI.confirm({ title: 'タイトルへ戻る', text: '冒険は自動でセーブされています。タイトル画面に戻りますか？', ok: '戻る', onOk: function () { UI.toTitle(); } });
    } }
  ];
  /** メニューの DOM を作る。onClose はメニューを閉じたとき */
  Hud.buildMenu = function (onPick) {
    const nav = h('nav', { class: 'ex-menu', 'aria-label': 'コマンド', hidden: true });
    const list = h('ul', { class: 'ex-menu-list' });
    MENU.forEach(function (m) {
      list.appendChild(h('li', null, h('button', { type: 'button', class: 'ex-menu-item', 'data-menu': m.id,
        onclick: function () { G.Sfx.play('select'); onPick(m); } }, h('span', { class: 'ex-menu-cursor', 'aria-hidden': 'true' }), m.label)));
    });
    nav.appendChild(list);
    return nav;
  };
  Hud.MENU = MENU;
  Hud.relicsDialog = relicsDialog; Hud.bestiaryDialog = bestiaryDialog;
})(globalThis.G);
