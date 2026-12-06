/* ui-explore.js — 探索画面。canvas を1枚 (地形・人物) + UI 用1枚 (ウィンドウ類) 重ね、
   DOM は作り直さずに毎フレーム描き直す。1歩ごとの行動は UI.act の速い経路 (Explore.afterAct) で反映する。
   公開 (UI.Explore):
     afterAct(run, action) → bool   UI.act から呼ばれる。探索中の結果を画面に反映したら true (全面再描画しない)
     press(d) / release(d)          方向の押下・離す (キー・十字ボタン共通。押しっぱなしで歩き続ける)
     confirm() / cancel() / toggleMap() / releaseAll()
     active()                       探索画面が表示中か
     menuOpen() / menuMove(±1)      コマンドウィンドウ */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, PX = G.PX, Tl = PX.Tiles, Hud = UI.ExHud;
  const T = 16;
  const DX = G.DX, DY = G.DY;

  // ---------------- 調整値 ----------------
  const STEP_MS = 125;           // 1マスの移動 (最初の1歩)
  const RUN_MS = 100;            // 押しっぱなしで歩き続けるとき
  const SLIDE_MS = 62;           // 氷の上を1マス滑る時間
  const BUMP_MS = 170;           // 壁にぶつかったときの反動
  const NUDGE_PX = 3;
  const WIPE_MS = 560;           // 戦闘への切り替え (0.6秒未満)
  const FADE_MS = 420;           // 階段を下りたあとの暗転明け
  const ALERT_MS = 900;
  const VIEW_TILES_H = 14;       // 縦に見せたいマス数 (拡大率の目安)
  const MIN_TILES_W = 11;
  const MAX_TILES_W = 30, MAX_TILES_H = 20;
  const SEEN_R = 6, SEEN_R_DARK = 3;
  const LIGHT_R = 4.4;           // 暗い階で主人公のまわりが見える半径 (マス)
  const DARK_A = [0.95, 0.74, 0.45, 0];
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const BGM_BY_MAP = { b1: 'b1', b2: 'b2', b3: 'b3', d1: 'b1', d2: 'b2', d3: 'b3', town: 'title' };

  const S = {
    root: null, stage: null, cv: null, g: null, ucv: null, ug: null, menu: null, dk: null,
    s: 2, uiS: 1, vw: 0, vh: 0, uw: 0, uh: 0,
    run: null, mapId: null, mi: null, theme: 'torch', layer: null, layerKey: '', lights: [],
    hero: null, mobs: {}, fx: [], msg: null, lastMsg: null, banner: null, fade: null, trans: null,
    mapOpen: false, menuOpen: false, held: [], queued: null, heldAtMsg: {}, streak: 0, lastStepEnd: 0,
    seen: null, seenKey: '', raf: 0, lastActKind: null
  };
  const Explore = UI.Explore = {};

  function now() { return performance.now(); }
  function sfx(n) { if (G.Sfx) G.Sfx.play(n); }
  function hash(s) { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return Math.abs(x); }

  // ---------------- 開閉状態 ----------------
  function isOpen(ch, x, y) {
    const f = S.run ? S.run.world.flags : {}, id = S.mapId;
    if (ch === '+') return !!f[id + ':door:' + x + ',' + y];
    if (ch === 'G') return !!f[id + ':gate'];
    if (ch === '>') return !!f[id + ':boss'];
    if (ch === '*' || ch === '_' || (G.OBSTACLES && G.OBSTACLES[ch])) return S.run ? G.tileOpen(S.run, id, ch, x, y) : false;
    return true;
  }
  function flagsKey(run) {
    const id = run.world.map;
    return id + '|' + Object.keys(run.world.flags).filter(function (k) { return k.indexOf(id + ':') === 0; }).sort().join(',');
  }

  // ---------------- 見た範囲の記録 (自動マッピング) ----------------
  function seenStoreKey(run) { return 'ed-seen:' + run.seed + ':' + run.world.map; }
  function loadSeen(run, mi) {
    const key = seenStoreKey(run);
    S.seenKey = key;
    S.seen = new Uint8Array(mi.w * mi.h);
    try {
      const v = sessionStorage.getItem(key);
      if (v && v.length === mi.w * mi.h) for (let i = 0; i < v.length; i++) S.seen[i] = v.charCodeAt(i) === 49 ? 1 : 0;
    } catch (e) { /* 保存できない環境では、この画面を開いている間だけ覚える */ }
  }
  function saveSeen() {
    try { sessionStorage.setItem(S.seenKey, Array.prototype.join.call(S.seen, '')); } catch (e) { /* 同上 */ }
  }
  /** 主人公から見通せる範囲 (壁・閉じた扉で止まる) を塗る */
  function markSeen(run) {
    const mi = S.mi, w = run.world, R = G.MAPS[S.mapId].dark ? SEEN_R_DARK : SEEN_R;
    const q = [[w.x, w.y, 0]], vis = new Uint8Array(mi.w * mi.h);
    vis[w.y * mi.w + w.x] = 1;
    let changed = false;
    const mark = function (x, y) {
      if (x < 0 || y < 0 || x >= mi.w || y >= mi.h) return;
      const i = y * mi.w + x;
      if (!S.seen[i]) { S.seen[i] = 1; changed = true; }
    };
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi];
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) mark(c[0] + ox, c[1] + oy);
      if (c[2] >= R) continue;
      for (let d = 0; d < 4; d++) {
        const nx = c[0] + DX[d], ny = c[1] + DY[d];
        if (nx < 0 || ny < 0 || nx >= mi.w || ny >= mi.h || vis[ny * mi.w + nx]) continue;
        vis[ny * mi.w + nx] = 1;
        const ch = mi.tiles[ny][nx];
        if (ch === '#' || ch === 'T' || ((ch === '+' || ch === 'G') && !isOpen(ch, nx, ny))) { mark(nx, ny); continue; }
        q.push([nx, ny, c[2] + 1]);
      }
    }
    if (changed) saveSeen();
  }

  // ---------------- DOM ----------------
  function padButton(cls, label, aria, onDown, onUp) {
    const b = h('button', { type: 'button', class: cls, 'aria-label': aria }, label);
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); b.classList.add('is-on'); onDown(); });
    const up = function () { if (!b.classList.contains('is-on')) return; b.classList.remove('is-on'); if (onUp) onUp(); };
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { b.addEventListener(ev, up); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    return b;
  }
  /** 十字ボタン: 指を滑らせると向きが変わる (中央付近は無反応) */
  function buildDpad() {
    const arms = ['up', 'right', 'down', 'left'].map(function (n, d) { return h('span', { class: 'ex-dpad-arm ex-dpad-arm--' + n, 'data-d': String(d), 'aria-hidden': 'true' }); });
    const pad = h('div', { class: 'ex-dpad', role: 'group', 'aria-label': '十字ボタン（移動）' }, arms, h('span', { class: 'ex-dpad-hub', 'aria-hidden': 'true' }));
    let cur = -1, pid = null;
    const setDir = function (d) {
      if (d === cur) return;
      if (cur >= 0) { Explore.release(cur); arms[cur].classList.remove('is-on'); }
      cur = d;
      if (d >= 0) { arms[d].classList.add('is-on'); Explore.press(d); }
    };
    const dirAt = function (e) {
      const r = pad.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < r.width * 0.12) return cur;
      return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    };
    pad.addEventListener('pointerdown', function (e) {
      e.preventDefault(); pid = e.pointerId;
      try { pad.setPointerCapture(pid); } catch (err) { /* 未対応でも動く */ }
      setDir(dirAt(e));
    });
    pad.addEventListener('pointermove', function (e) { if (pid === e.pointerId) setDir(dirAt(e)); });
    const end = function (e) { if (pid !== e.pointerId) return; pid = null; setDir(-1); };
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    pad.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    return pad;
  }
  function build() {
    S.cv = h('canvas', { class: 'ex-world', 'aria-hidden': 'true' });
    S.ucv = h('canvas', { class: 'ex-ui', 'aria-hidden': 'true' });
    S.g = S.cv.getContext('2d'); S.ug = S.ucv.getContext('2d');
    S.dk = document.createElement('canvas');
    S.menu = Hud.buildMenu(function (m) { closeMenu(true); m.run(S.run); });
    const tools = h('div', { class: 'ex-tools' },
      h('button', { type: 'button', class: 'ex-tool', 'data-act': 'ex-map', 'aria-label': '地図（M）', onclick: function () { Explore.toggleMap(); } }, h('span', { class: 'ex-tool-ico ex-tool-ico--map', 'aria-hidden': 'true' }), h('span', { class: 'ex-tool-label', text: '地図' })),
      h('button', { type: 'button', class: 'ex-tool', 'data-act': 'ex-menu', 'aria-label': 'メニュー（X）', onclick: function () { if (S.menuOpen) closeMenu(); else openMenu(); } }, h('span', { class: 'ex-tool-ico ex-tool-ico--menu', 'aria-hidden': 'true' }), h('span', { class: 'ex-tool-label', text: 'メニュー' })));
    S.stage = h('div', { class: 'ex-stage' }, S.cv, S.ucv, tools, S.menu,
      h('p', { class: 'sr-only', 'aria-live': 'polite', id: 'ex-live' }));
    const pad = h('div', { class: 'ex-pad' },
      buildDpad(),
      h('div', { class: 'ex-ab' },
        padButton('ex-btn ex-btn--b', 'B', 'B（戻る・メニュー）', function () { Explore.cancel(); }),
        padButton('ex-btn ex-btn--a', 'A', 'A（調べる・決定）', function () { Explore.confirm(); })));
    const keys = h('p', { class: 'ex-keys' },
      kbd('↑↓←→'), '歩く　', kbd('Z'), '調べる・決定　', kbd('X'), 'メニュー　', kbd('M'), '地図');
    S.root = h('section', { class: 'ex', 'aria-label': '探索' }, S.stage, pad, keys);
    S.stage.addEventListener('pointerdown', function (e) {
      // 画面タップ: メッセージを送る / 地図を閉じる
      if (e.target !== S.ucv && e.target !== S.cv) return;
      if (S.msg) { e.preventDefault(); Explore.confirm(); } else if (S.mapOpen) { e.preventDefault(); Explore.toggleMap(); }
    });
    if (globalThis.ResizeObserver) new ResizeObserver(layout).observe(S.stage);
    globalThis.addEventListener('resize', layout);
    globalThis.addEventListener('blur', Explore.releaseAll);
  }
  function kbd(t) { return h('kbd', { text: t }); }

  /** 画面の大きさから整数倍率と内部解像度を決める */
  function layout() {
    if (!S.stage || !S.stage.isConnected) return;
    const aw = S.stage.clientWidth, ah = S.stage.clientHeight;
    if (!aw || !ah) return;
    let s = Math.max(2, Math.round(ah / (VIEW_TILES_H * T)));
    while (s > 2 && aw / s < MIN_TILES_W * T) s--;
    const vw = Math.min(Math.floor(aw / s), MAX_TILES_W * T) & ~1, vh = Math.min(Math.floor(ah / s), MAX_TILES_H * T) & ~1;
    const uiS = s >= 3 ? 2 : 1;
    const cssW = vw * s, cssH = vh * s;
    if (S.s === s && S.vw === vw && S.vh === vh && S.cv.width === vw) return;
    S.s = s; S.vw = vw; S.vh = vh; S.uiS = uiS;
    S.cv.width = vw; S.cv.height = vh;
    S.uw = Math.floor(cssW / uiS); S.uh = Math.floor(cssH / uiS);
    S.ucv.width = S.uw; S.ucv.height = S.uh;
    [S.cv, S.ucv].forEach(function (c) {
      c.style.width = cssW + 'px'; c.style.height = cssH + 'px';
      c.style.left = Math.floor((aw - cssW) / 2) + 'px'; c.style.top = Math.floor((ah - cssH) / 2) + 'px';
    });
    S.stage.style.setProperty('--ex-view-w', cssW + 'px');
    S.dk.width = Math.ceil(vw / 2); S.dk.height = Math.ceil(vh / 2);
    S.g.imageSmoothingEnabled = false; S.ug.imageSmoothingEnabled = false;
    if (S.msg && S.run) S.msg = Hud.makeMsg(S.msg.src, Hud.msgBox(S.uw, S.uh, S.uiS).textW, S.uiS, -1e9);
  }

  // ---------------- 状態の同期 ----------------
  function setupMap(run) {
    const w = run.world;
    S.mapId = w.map; S.mi = G.mapInfo(w.map); S.theme = G.MAPS[w.map].theme || 'torch';
    S.layerKey = ''; S.lights = Tl.lights(S.mi); S.mobs = {}; S.fx = [];
    S.hero = { x: w.x, y: w.y, fx: w.x, fy: w.y, t0: 0, dur: 0, until: 0, frame: 1, nudge: null, dir: w.dir };
    S.stage.dataset.theme = S.theme;
    loadSeen(run, S.mi);
  }
  function syncLayer(run) {
    const k = flagsKey(run) + '|' + S.theme;
    if (k === S.layerKey) return;
    S.layerKey = k;
    S.layer = Tl.buildLayer(S.mi, S.theme, isOpen);
  }
  function heroPos(t) {
    const H = S.hero, p = H.dur ? Math.min(1, (t - H.t0) / H.dur) : 1;
    let x = H.fx + (H.x - H.fx) * p, y = H.fy + (H.y - H.fy) * p;
    if (H.nudge) {
      const q = (t - H.nudge.t0) / BUMP_MS;
      if (q >= 1) H.nudge = null;
      else { const a = Math.sin(Math.PI * q) * NUDGE_PX / T; x += DX[H.nudge.d] * a; y += DY[H.nudge.d] * a; }
    }
    return { x: x, y: y, p: p };
  }
  function mobPos(m, t) {
    const p = m.dur ? Math.min(1, (t - m.t0) / m.dur) : 1;
    return { x: m.fx + (m.x - m.fx) * p, y: m.fy + (m.y - m.fy) * p };
  }
  function bump(d) {
    const t = now();
    S.hero.nudge = { d: d, t0: t };
    S.hero.until = t + BUMP_MS + 40;
    S.hero.dir = d;
    S.streak = 0;
    sfx('bump');
  }

  /** エンジンの状態を画面へ。a は直前の行動 (なければ瞬時に合わせる) */
  function sync(run, a) {
    const w = run.world, t = now();
    S.run = run;
    if (S.mapId !== w.map) {
      const changed = !!S.mapId;
      setupMap(run);
      if (changed) S.fade = { t0: t };
    }
    syncLayer(run);
    const H = S.hero, moved = H.x !== w.x || H.y !== w.y;
    H.dir = w.dir;
    if (moved) {
      const cur = heroPos(t), dist = Math.abs(w.x - H.x) + Math.abs(w.y - H.y);
      if (a && a.t === 'mv' && dist <= 30) {
        const dur = dist > 1 ? STEP_MS * 0.6 + SLIDE_MS * (dist - 1) : (S.streak > 1 ? RUN_MS : STEP_MS);
        H.fx = cur.x; H.fy = cur.y; H.t0 = t; H.dur = dur; H.until = t + dur;
        H.frame = H.frame === 1 ? 2 : 1;
        H.slide = dist > 1;
        S.streak++;
        sfx(dist > 1 ? 'slide' : 'step');
      } else { H.fx = w.x; H.fy = w.y; H.dur = 0; H.until = 0; }
      H.x = w.x; H.y = w.y;
    } else if (a && a.t === 'mv') bump(a.d);
    // 敵シンボル
    const St = G.worldState(run), seenKeys = {};
    Object.keys(St.mobs).forEach(function (k) {
      if (St.gone[k]) return;
      const m = St.mobs[k], d = S.mobs[k];
      seenKeys[k] = 1;
      if (!d) { S.mobs[k] = { x: m.x, y: m.y, fx: m.x, fy: m.y, t0: 0, dur: 0, seed: hash(k) }; return; }
      if (d.x !== m.x || d.y !== m.y) {
        const cur = mobPos(d, t), near = Math.abs(d.x - m.x) + Math.abs(d.y - m.y) === 1;
        if (a && a.t === 'mv' && near) { d.fx = cur.x; d.fy = cur.y; d.t0 = t; d.dur = S.streak > 1 ? RUN_MS : STEP_MS; }
        else { d.fx = m.x; d.fy = m.y; d.dur = 0; }
        d.x = m.x; d.y = m.y;
      }
    });
    Object.keys(S.mobs).forEach(function (k) {
      if (seenKeys[k]) return;
      const d = S.mobs[k];
      for (let i = 0; i < 4; i++) S.fx.push({ k: 'sparkle', x: d.x + 0.5 + (i % 2 ? 0.3 : -0.3), y: d.y + 0.4 + (i < 2 ? -0.3 : 0.2), t0: t + i * 60, dur: 520 });
      delete S.mobs[k];
    });
    // 文章
    if (w.msg && w.msg !== S.lastMsg) openMsg(w.msg);
    S.lastMsg = w.msg;
    markSeen(run);
    if (G.Bgm && run.phase === 'explore') G.Bgm.play(BGM_BY_MAP[w.map] || 'b1');
  }

  function openMsg(m) {
    S.msg = Hud.makeMsg(m, Hud.msgBox(S.uw || 320, S.uh || 240, S.uiS).textW, S.uiS, now());
    S.msg.src = m;
    // 押しっぱなしの方向キーでは閉じない (読む前に流れないように)
    S.heldAtMsg = {};
    S.held.forEach(function (d) { S.heldAtMsg[d] = 1; });
    S.queued = null;
    const live = UI.$('#ex-live');
    if (live) live.textContent = (m.who ? m.who + '：' : '') + (m.lines || []).join(' ');
  }

  /** 演出イベント (G.worldFx) を取り出して音と吹き出しにする */
  function drainWorldFx(run) {
    const list = G.worldFx.splice(0, G.worldFx.length), t = now();
    let slid = false;
    list.forEach(function (e) {
      switch (e.t) {
        case 'enterMap': S.banner = { text: G.MAPS[e.id].name, t0: t + (S.fade ? 250 : 0) }; break;
        case 'alert': sfx('alert'); S.fx.push({ k: 'alert', key: e.key, t0: t, dur: ALERT_MS }); break;
        case 'lost': S.fx.push({ k: 'what', key: e.key, t0: t, dur: 700 }); break;
        case 'slide': slid = true; break;
        case 'stairs': sfx('stairs'); S.fade = { t0: t }; break;
        case 'door': sfx('door'); S.fx.push({ k: 'sparkle', x: e.x + 0.5, y: e.y + 0.5, t0: t, dur: 480 }); break;
        case 'chest': sfx('chestOpen'); S.fx.push({ k: 'sparkle', x: e.x + 0.5, y: e.y + 0.2, t0: t + 80, dur: 520 }); break;
        case 'gate': sfx('gate'); break;
        case 'trap': sfx('hurt'); S.fx.push({ k: 'sparkle', x: e.x + 0.5, y: e.y + 0.5, t0: t, dur: 400 }); S.shake = { t0: t }; break;
        case 'fieldSkill': sfx('door'); for (let i = 0; i < 6; i++) S.fx.push({ k: 'sparkle', x: e.x + 0.5 + Math.cos(i) * 0.4, y: e.y + 0.5 + Math.sin(i) * 0.4, t0: t + i * 50, dur: 520 }); break;
        case 'crush': sfx('slash'); break;
        default: break;
      }
    });
    if (slid) sfx('slide');
  }

  // ---------------- 入力 ----------------
  function busy() {
    return !S.run || S.run.phase !== 'explore' || UI.locked || UI.modalOpen() || !!S.msg || S.mapOpen || S.menuOpen || !!S.trans;
  }
  function canStep(t) { return !busy() && t >= S.hero.until; }
  function step(d) {
    const run = S.run, w = run.world, nx = w.x + DX[d], ny = w.y + DY[d];
    S.queued = null;
    if (!G.mobAt(run, nx, ny) && !G.worldPassable(run, nx, ny)) {
      const ch = G.tileAt(run, nx, ny);
      // ただの壁で、もうその向きを向いているなら、エンジンを通さず反応だけ返す
      if (w.dir === d && ch !== '+' && ch !== 'G' && ch !== '>') { bump(d); return; }
    }
    S.lastActKind = null;
    UI.act({ t: 'mv', d: d });
  }
  Explore.press = function (d) {
    if (S.menuOpen) { if (d === 0 || d === 2) Explore.menuMove(d === 0 ? -1 : 1); return; }
    if (S.held.indexOf(d) < 0) S.held.push(d);
    if (S.msg) {
      // 押し直したときだけ: 全文なら閉じて歩き出す
      if (!S.heldAtMsg[d] && Hud.msgFull(S.msg, now())) closeMsg();
      else return;
    }
    const t = now();
    if (canStep(t)) step(d);
    else if (!busy()) S.queued = d;
  };
  Explore.release = function (d) {
    const i = S.held.indexOf(d);
    if (i >= 0) S.held.splice(i, 1);
    delete S.heldAtMsg[d];
    if (!S.held.length) S.streak = 0;
  };
  Explore.releaseAll = function () { S.held = []; S.heldAtMsg = {}; S.queued = null; S.streak = 0; };
  function closeMsg() { S.msg = null; sfx('click'); }

  Explore.confirm = function () {
    if (!Explore.active()) return;
    if (S.menuOpen) { const f = document.activeElement; if (f && f.classList.contains('ex-menu-item')) f.click(); return; }
    if (S.mapOpen) { Explore.toggleMap(); return; }
    if (S.msg) { if (Hud.msgAdvance(S.msg, now())) closeMsg(); return; }
    if (busy() || now() < S.hero.until) return;
    const run = S.run, w = run.world, f = G.facing(run);
    const nx = w.x + DX[w.dir], ny = w.y + DY[w.dir];
    if (!f) {
      // 何もない所を調べても反応を返す
      S.fx.push({ k: 'what', hero: true, t0: now(), dur: 650 });
      sfx('back');
      return;
    }
    S.lastActKind = f.k;
    UI.act({ t: 'act' });
  };
  Explore.cancel = function () {
    if (!Explore.active()) return;
    if (S.menuOpen) { closeMenu(); return; }
    if (S.mapOpen) { Explore.toggleMap(); return; }
    if (S.msg) { if (Hud.msgFull(S.msg, now())) closeMsg(); else S.msg.t0 = -1e9; return; }
    if (busy()) return;
    openMenu();
  };
  Explore.toggleMap = function () {
    if (!Explore.active() || S.menuOpen || S.msg || S.trans) return;
    S.mapOpen = !S.mapOpen;
    sfx(S.mapOpen ? 'select' : 'back');
    const b = UI.$('[data-act="ex-map"]', S.root);
    if (b) b.setAttribute('aria-pressed', String(S.mapOpen));
  };
  function openMenu() {
    if (S.menuOpen || busy()) return;
    S.menuOpen = true; S.menu.hidden = false;
    Explore.releaseAll();
    sfx('select');
    const first = UI.$('.ex-menu-item', S.menu);
    if (first) first.focus();
  }
  function closeMenu(silent) {
    if (!S.menuOpen) return;
    S.menuOpen = false; S.menu.hidden = true;
    if (!silent) sfx('back');
    const main = UI.$('#main');
    if (main && S.menu.contains(document.activeElement)) main.focus({ preventScroll: true });
  }
  Explore.menuOpen = function () { return S.menuOpen; };
  Explore.menuMove = function (dir) {
    const items = UI.$$('.ex-menu-item', S.menu), i = items.indexOf(document.activeElement);
    const n = items[(i < 0 ? 0 : i + dir + items.length) % items.length];
    if (n) { n.focus(); sfx('click'); }
  };
  Explore.active = function () { return !!(S.root && S.root.isConnected && UI.run && UI.view === 'game' && UI.run.phase === 'explore'); };

  // ---------------- UI.act からの速い経路 ----------------
  Explore.afterAct = function (run, a) {
    if (!S.root || !S.root.isConnected) { G.worldFx.length = 0; return false; }
    drainWorldFx(run);
    if (S.lastActKind === 'spring') {
      sfx('spring');
      const t = now();
      for (let i = 0; i < 5; i++) S.fx.push({ k: 'sparkle', x: run.world.x + 0.5 + Math.cos(i * 1.26) * 0.7, y: run.world.y + 0.3 + Math.sin(i * 1.26) * 0.5, t0: t + i * 70, dur: 520 });
    }
    S.lastActKind = null;
    // 町の施設: 話しかけたら施設の画面を開く (あいさつの文は画面に含める)
    if (run.phase === 'explore' && run.world.svc && UI.Town) {
      const k = run.world.svc;
      run.world.svc = null; run.world.msg = null;
      sync(run, a);
      setTimeout(function () { UI.Town.open(k); }, 0);
      return true;
    }
    if (run.phase === 'explore') { sync(run, a); return true; }
    if (run.phase === 'combat') { toBattle(run, a); return true; }
    return false;   // 報酬・店・祭壇・鍛冶は通常の画面切り替え
  };

  /** 戦闘への切り替え: 白く光る → ドットが崩れて暗転 → 「先制！」「不意打ち！」 (合計 0.6 秒未満) */
  function toBattle(run, a) {
    const bt = run.world.battle || {}, t = now();
    if (a && a.t === 'mv' && S.hero.x === run.world.x && S.hero.y === run.world.y) S.hero.nudge = { d: a.d, t0: t };
    if (a && a.t === 'act') { S.hero.nudge = { d: run.world.dir, t0: t }; sfx('slash'); }
    S.hero.dir = run.world.dir;
    Explore.releaseAll();
    S.msg = null; S.mapOpen = false;
    sfx('encounter');
    if (bt.side === 'pre') setTimeout(function () { sfx('alert'); }, 120);
    const done = function () {
      S.trans = null;
      UI.locked = false;
      document.body.classList.remove('is-locked');
      UI.render();
      if (UI.Fx && UI.Fx.intro && run.phase === 'combat') UI.Fx.intro(run);
    };
    if (UI.motionOff()) { done(); return; }
    UI.locked = true;
    document.body.classList.add('is-locked');
    S.trans = { t0: t, side: bt.side, kind: bt.kind };
    setTimeout(done, WIPE_MS);
  }

  // ---------------- 描画 ----------------
  function camera(hp) {
    const mw = S.mi.w * T, mh = S.mi.h * T;
    // メッセージが出ている間は主人公が窓に隠れないよう、少し上へずらす
    const lift = S.msg ? Math.round(Hud.msgBox(S.uw, S.uh, S.uiS).h * S.uiS / S.s / 2) : 0;
    let cx = Math.round((hp.x + 0.5) * T - S.vw / 2), cy = Math.round((hp.y + 0.5) * T - S.vh / 2) + lift;
    cx = mw <= S.vw ? Math.round((mw - S.vw) / 2) : Math.max(0, Math.min(mw - S.vw, cx));
    cy = mh <= S.vh ? Math.round((mh - S.vh) / 2) : Math.max(0, Math.min(mh - S.vh, cy));
    return { x: cx, y: cy };
  }
  function shadowAt(g, cx, by, w) {
    g.fillStyle = 'rgba(6,4,16,0.42)';
    g.fillRect(cx - (w >> 1) + 1, by - 1, w - 2, 1);
    g.fillRect(cx - (w >> 1), by, w, 1);
    g.fillRect(cx - (w >> 1) + 1, by + 1, w - 2, 1);
  }
  /** 敵の向き (背後が分かるように、向いている側に小さな矢印) */
  function facingMark(g, cx, cy, half, dir, alert, t) {
    const img = Tl.arrow(dir, alert), pulse = Math.floor(t / 300) % 2;
    const ax = cx + DX[dir] * (half + 3 + pulse), ay = cy + DY[dir] * (half + 3 + pulse);
    g.drawImage(img, Math.round(ax - img.width / 2), Math.round(ay - img.height / 2));
  }

  function drawEntities(g, run, t, hp) {
    const St = G.worldState(run), list = [];
    S.mi.ents.forEach(function (e) {
      const d = e.def;
      if (d.t === 'mob' || d.t === 'tip') return;
      const on = d.t === 'switch' ? !!run.world.flags[S.mapId + ':gate'] : !!St.used[e.key];
      if (d.t === 'item' && on) return;
      const img = Tl.obj(d.t, on, d.look);
      if (img) list.push({ y: e.y, z: 0, draw: function () { g.drawImage(img, e.x * T, e.y * T); } });
    });
    Object.keys(S.mobs).forEach(function (k) {
      const d = S.mobs[k], m = St.mobs[k];
      if (!m) return;
      const p = mobPos(d, t);
      list.push({ y: p.y, z: 1, draw: function () { drawMob(g, m, d, p, t); } });
    });
    list.push({ y: hp.y, z: 2, draw: function () { drawHero(g, run, hp, t); } });
    list.sort(function (a, b) { return a.y - b.y || a.z - b.z; });
    list.forEach(function (o) { o.draw(); });
  }
  function drawMob(g, m, d, p, t) {
    const size = m.pool === 'boss' ? 32 : m.pool === 'elite' ? 24 : 16;
    const img = PX.enemySprite(m.lead, size);
    const cx = Math.round((p.x + 0.5) * T), by = Math.round((p.y + 1) * T) - 1;
    const sleeping = m.ai === 'sleep';
    const bob = sleeping ? 0 : (Math.floor((t + d.seed % 700) / 380) % 2);
    const weak = G.mobIsWeak(S.run, m);
    shadowAt(g, cx, by - 1, Math.min(14, size - 4));
    g.save();
    if (weak) g.globalAlpha = 0.5;   // 格下: 半透明 (触れるだけで倒せる)
    if (m.dir === 3) { g.translate(cx * 2, 0); g.scale(-1, 1); }
    g.drawImage(img, cx - (size >> 1), by - size - bob + 1);
    g.restore();
    if (!sleeping && !weak && m.pool !== 'boss') facingMark(g, cx, by - (size >> 1) - bob, Math.max(8, size >> 1), m.dir, !!m.alert, t);
  }
  function drawHero(g, run, hp, t) {
    const H = S.hero;
    const walking = hp.p < 1 && !H.slide;
    const frame = walking && hp.p < 0.75 ? H.frame : 0;
    const img = Tl.hero(run.element, H.dir, frame);
    const x = Math.round(hp.x * T), y = Math.round(hp.y * T) - 2 - (walking && hp.p > 0.2 && hp.p < 0.6 ? 1 : 0);
    shadowAt(g, x + 8, Math.round(hp.y * T) + 14, 10);
    g.drawImage(img, x, y);
    // 戦闘直後の無敵の間は点滅で知らせる
    if (run.world.safe > 0 && Math.floor(t / 120) % 2) { g.globalAlpha = 0.35; g.globalCompositeOperation = 'lighter'; g.drawImage(img, x, y); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
  }
  /** 吹き出し・きらめき・Zz (暗闇の上に描く) */
  function drawFxLayer(g, run, t, hp) {
    const St = G.worldState(run);
    Object.keys(S.mobs).forEach(function (k) {
      const m = St.mobs[k];
      if (!m || m.ai !== 'sleep') return;
      const p = mobPos(S.mobs[k], t), z = Tl.fx('zz'), f = Math.floor(t / 500) % 3;
      g.drawImage(z, Math.round((p.x + 0.6) * T) + f, Math.round(p.y * T) - 8 - f * 2);
    });
    S.fx = S.fx.filter(function (e) { return t < e.t0 + e.dur; });
    S.fx.forEach(function (e) {
      const q = (t - e.t0) / e.dur;
      if (q < 0) return;
      let x, y;
      if (e.key) { const d = S.mobs[e.key]; if (!d) return; const p = mobPos(d, t); x = p.x + 0.5; y = p.y; }
      else if (e.hero) { x = hp.x + 0.5; y = hp.y; }
      else { x = e.x; y = e.y; }
      if (e.k === 'sparkle') {
        const img = Tl.fx('sparkle', Math.min(3, Math.floor(q * 4)));
        g.drawImage(img, Math.round(x * T) - 2, Math.round(y * T) - 2 - Math.round(q * 4));
        return;
      }
      const img = Tl.fx(e.k);
      const size = e.key && St.mobs[e.key] ? (St.mobs[e.key].pool === 'boss' ? 32 : St.mobs[e.key].pool === 'elite' ? 24 : 16) : 16;
      const pop = q < 0.15 ? Math.round((1 - q / 0.15) * 4) : 0;
      g.drawImage(img, Math.round(x * T) - (img.width >> 1), Math.round((y + 1) * T) - size - img.height - 1 + pop);
    });
  }
  /** 暗い階: 主人公と松明のまわりだけ見える (4段階 + ディザ) */
  function drawDark(g, cam, hp, t) {
    const dw = S.dk.width, dh = S.dk.height, dg = S.dk.getContext('2d');
    const img = dg.createImageData(dw, dh), d = img.data;
    const flick = 1 + 0.04 * Math.sin(t / 90) + 0.03 * Math.sin(t / 37);
    const src = [{ x: (hp.x + 0.5) * T, y: (hp.y + 0.5) * T, r: LIGHT_R * T * flick }];
    S.lights.forEach(function (L) {
      const lx = L.x * T, ly = L.y * T, r = L.r * T * (L.flick ? flick : 1);
      if (lx + r < cam.x || lx - r > cam.x + S.vw || ly + r < cam.y || ly - r > cam.y + S.vh) return;
      src.push({ x: lx, y: ly, r: r });
    });
    for (let cy = 0; cy < dh; cy++) for (let cx = 0; cx < dw; cx++) {
      const wx = cam.x + cx * 2 + 1, wy = cam.y + cy * 2 + 1;
      let l = 0;
      for (let i = 0; i < src.length; i++) {
        const s = src[i], dd = Math.hypot(wx - s.x, wy - s.y) / s.r;
        if (dd < 1) l = Math.max(l, 1 - dd);
      }
      const v = l * 3.6 + BAYER[(cx & 3) + (cy & 3) * 4] / 16 - 0.4;
      const lv = Math.max(0, Math.min(3, Math.floor(v)));
      const i4 = (cy * dw + cx) * 4;
      d[i4] = 4; d[i4 + 1] = 2; d[i4 + 2] = 12; d[i4 + 3] = Math.round(DARK_A[lv] * 255);
    }
    dg.putImageData(img, 0, 0);
    g.drawImage(S.dk, 0, 0, dw * 2, dh * 2);
  }
  /** 明るい階: 松明のあたたかい光 */
  function drawGlow(g, cam, t) {
    const P = Tl.THEMES[S.theme];
    g.globalCompositeOperation = 'lighter';
    const night = G.isNight(S.run);
    S.lights.forEach(function (L) {
      if (!L.flick && !(L.win && night)) return;
      const lx = L.x * T - cam.x, ly = L.y * T - cam.y;
      if (lx < -64 || ly < -64 || lx > S.vw + 64 || ly > S.vh + 64) return;
      const r = L.win ? 44 : 30 + 2 * Math.sin(t / 120 + lx);
      const gr = g.createRadialGradient(lx, ly, 2, lx, ly, r);
      gr.addColorStop(0, P.light + '0.22)'); gr.addColorStop(1, P.light + '0)');
      g.fillStyle = gr; g.fillRect(lx - r, ly - r, r * 2, r * 2);
    });
    g.globalCompositeOperation = 'source-over';
  }

  // 地脈: 属性色のルーンが床で明滅する (その上で戦うと、その属性のカードが強くなる)
  const LEY_COL = { fire: '#ff7a3d', ice: '#6cd4ff', storm: '#ffd84a', shadow: '#b77cff' };
  function drawLey(g, run, t, x0, y0) {
    const ley = G.worldState(run).ley;
    if (!ley) return;
    const x1 = x0 + Math.ceil(S.vw / T) + 2, y1 = y0 + Math.ceil(S.vh / T) + 2;
    Object.keys(ley).forEach(function (k) {
      const p = k.split(','), x = +p[0], y = +p[1];
      if (x < x0 || x > x1 || y < y0 || y > y1) return;
      const ox = x * T, oy = y * T, on = Math.floor(t / 400 + x + y) % 3;
      g.globalAlpha = 0.28 + on * 0.08;
      g.fillStyle = LEY_COL[ley[k]];
      g.fillRect(ox + 1, oy + 1, T - 2, T - 2);
      g.globalAlpha = 0.85;
      g.fillRect(ox + 7, oy + 3, 2, 10); g.fillRect(ox + 3, oy + 7, 10, 2);
      g.globalAlpha = 1;
    });
  }
  function drawWorld(t) {
    const g = S.g, run = S.run, hp = heroPos(t), cam = camera(hp);
    const P = Tl.THEMES[S.theme];
    g.fillStyle = P.top[0]; g.fillRect(0, 0, S.vw, S.vh);
    g.save();
    g.translate(-cam.x, -cam.y);
    g.drawImage(S.layer, 0, 0);
    const x0 = Math.floor(cam.x / T) - 1, y0 = Math.floor(cam.y / T) - 1;
    Tl.drawAnim(g, S.mi, S.theme, x0, y0, x0 + Math.ceil(S.vw / T) + 2, y0 + Math.ceil(S.vh / T) + 2, t, isOpen);
    drawLey(g, run, t, x0, y0);
    drawEntities(g, run, t, hp);
    g.restore();
    const dark = G.MAPS[S.mapId].dark;
    // 夜: 全体を青く沈める (暗い階はもともと暗いのでそのまま)
    if (!dark && G.isNight(run)) { g.fillStyle = 'rgba(8,12,48,0.42)'; g.fillRect(0, 0, S.vw, S.vh); }
    if (dark) drawDark(g, cam, hp, t); else drawGlow(g, cam, t);
    g.save();
    g.translate(-cam.x, -cam.y);
    drawFxLayer(g, run, t, hp);
    g.restore();
  }

  function drawUi(t) {
    const g = S.ug, run = S.run;
    g.clearRect(0, 0, S.uw, S.uh);
    if (S.fade) {
      const q = (t - S.fade.t0) / FADE_MS;
      if (q >= 1) S.fade = null;
      else { g.fillStyle = 'rgba(0,0,0,' + (1 - Math.max(0, q)).toFixed(3) + ')'; g.fillRect(0, 0, S.uw, S.uh); }
    }
    if (!S.trans) Hud.drawStatus(g, run, S.uiS, t);
    if (S.banner) {
      const bt = t - S.banner.t0;
      if (bt > Hud.BANNER_MS) S.banner = null; else Hud.drawBanner(g, S.banner.text, S.uw, S.uh, S.uiS, bt);
    }
    if (!S.trans && !S.mapOpen && !S.msg) drawHouseLabels(g, run, t);
    if (!S.trans && !S.mapOpen) drawMini(g, run);
    drawChat(g, run, t);
    if (S.mapOpen) Hud.drawMap(g, run, S.mi, S.seen, isOpen, S.uw, S.uh, S.uiS, t);
    if (S.msg && !S.mapOpen) Hud.drawMsg(g, S.msg, S.uw, S.uh, S.uiS, t);
    if (S.trans) drawWipe(g, t);
  }
  /** 町の家の名札: 屋根の上に「宿屋」などを常に出す。戸口の前に立つと金色に光る。まだ開いていない店は暗く「準備中」 */
  const labelCache = {};
  function drawHouseLabels(g, run, t) {
    const houses = G.MAPS[S.mapId].houses;
    if (!houses) return;
    const cam = camera(heroPos(t)), k = S.s / S.uiS, fs = Math.max(11, Hud.fontSize(S.uiS) - 2), w = run.world;
    houses.forEach(function (hs) {
      const open = G.unlocked(run, hs.svc), doorX = hs.x + Math.floor(hs.w / 2);
      const near = w.x === doorX && w.y === hs.y + hs.h + 1;
      const text = hs.label + (open ? '' : '（準備中）'), key = text + '|' + fs + '|' + (near ? 1 : 0);
      const img = labelCache[key] || (labelCache[key] = Hud.txt(text, fs, near ? '#ffd84a' : null, true));
      const cx = ((hs.x + hs.w / 2) * T - cam.x) * k, top = (hs.y * T - cam.y) * k;
      const bw = img.width + 14, bh = fs + 10, bx = Math.round(cx - bw / 2), by = Math.round(top - bh + 4 + (near ? -2 * Math.abs(Math.sin(t / 260)) : 0));
      if (bx + bw < 0 || bx > S.uw || by + bh < 0 || by > S.uh) return;
      g.globalAlpha = open ? 1 : 0.6;
      Hud.win(g, bx, by, bw, bh, near ? { edge: '#ffd84a' } : null);
      g.drawImage(img, bx + 7, by + 5);
      g.globalAlpha = 1;
    });
  }
  /** 歩きながらのひとこと: 画面下に小さく 3.5 秒 (操作は止めない) */
  const CHAT_MS = 3500;
  function drawChat(g, run, t) {
    const c = run.world.chat;
    if (!c) return;
    if (c.n !== S.chatN) { S.chatN = c.n; S.chatT0 = t; }
    const q = t - S.chatT0;
    if (q > CHAT_MS || S.msg || S.mapOpen) return;
    const fs = Math.max(11, Hud.fontSize(S.uiS) - 2), maxW = Math.min(S.uw - 24, 360);
    const m = Hud.makeMsg({ lines: [c.who + '「' + c.text + '」'] }, maxW - 16, S.uiS, -1e9);
    const lines = m.pages[0].slice(0, 2), lh = fs + 4, w = maxW, hh = lines.length * lh + 12;
    g.globalAlpha = q < 200 ? q / 200 : q > CHAT_MS - 400 ? (CHAT_MS - q) / 400 : 1;
    Hud.win(g, 6, S.uh - hh - 8, w, hh);
    lines.forEach(function (l, i) { g.drawImage(Hud.txt(l, fs), 14, S.uh - hh - 2 + i * lh); });
    g.globalAlpha = 1;
  }
  /** ミニマップ: 右上に、主人公のまわりの踏んだ所だけ */
  const MINI_R = 8, MINI_C = 3;
  function drawMini(g, run) {
    const mi = S.mi, w = run.world, n = MINI_R * 2 + 1, sz = n * MINI_C;
    const x0 = S.uw - sz - 8, y0 = Math.ceil(64 / S.uiS) + 4;   // 右上の「地図・メニュー」ボタンの下
    g.fillStyle = 'rgba(4,6,22,0.55)'; g.fillRect(x0 - 2, y0 - 2, sz + 4, sz + 4);
    for (let dy = -MINI_R; dy <= MINI_R; dy++) for (let dx = -MINI_R; dx <= MINI_R; dx++) {
      const x = w.x + dx, y = w.y + dy;
      if (x < 0 || y < 0 || x >= mi.w || y >= mi.h || !S.seen[y * mi.w + x]) continue;
      const ch = mi.tiles[y][x];
      const solid = ch === '#' || ch === 'T' || ch === 'o' || ch === 'H' || (ch === '*' && !isOpen(ch, x, y));
      g.fillStyle = solid ? '#2a3170' : ch === '~' || ch === '^' ? '#1c2c6a' : ch === '>' || ch === '<' ? '#ff6b3d' : '#7f96f0';
      g.fillRect(x0 + (dx + MINI_R) * MINI_C, y0 + (dy + MINI_R) * MINI_C, MINI_C, MINI_C);
    }
    g.fillStyle = '#ffffff'; g.fillRect(x0 + MINI_R * MINI_C, y0 + MINI_R * MINI_C, MINI_C, MINI_C);
  }

  /** 戦闘への切り替え: 2度の白い閃光 → 主人公の位置から広がるブロック崩し → 帯の文字 */
  function drawWipe(g, t) {
    const q = (t - S.trans.t0) / WIPE_MS, uw = S.uw, uh = S.uh;
    if (q < 0.18) {
      if (Math.floor(q / 0.06) % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, 0, uw, uh); }
      return;
    }
    const p = (q - 0.18) / 0.62, B = 8 * (S.uiS === 1 ? 2 : 1);
    const hp = heroPos(t), cam = camera(hp);
    const hx = ((hp.x + 0.5) * T - cam.x) * S.s / S.uiS, hy = ((hp.y + 0.5) * T - cam.y) * S.s / S.uiS;
    const maxD = Math.hypot(uw, uh);
    g.fillStyle = '#05030c';
    for (let y = 0; y < uh; y += B) for (let x = 0; x < uw; x += B) {
      const dd = Math.hypot(x + B / 2 - hx, y + B / 2 - hy) / maxD + ((x / B * 7 + y / B * 13) % 5) * 0.03;
      if (dd < p * 1.15) g.fillRect(x, y, B, B);
      else if (dd < p * 1.15 + 0.05) g.fillRect(x + 2, y + 2, B - 4, B - 4);
    }
    const side = S.trans.side;
    if (q > 0.3 && (side === 'pre' || side === 'ambush')) {
      const label = side === 'pre' ? '先制！' : '不意打ち！';
      const col = side === 'pre' ? '#ffe08a' : '#ff6b74';
      const tt = PX.text(label, { size: Hud.fontSize(S.uiS) + 8, color: col, outline: '#0d0b1a', bold: true });
      const bh = tt.height + 14, y = Math.round(uh / 2 - bh / 2), slide = Math.max(0, 1 - (q - 0.3) / 0.15);
      g.fillStyle = side === 'pre' ? 'rgba(120,80,10,0.9)' : 'rgba(110,16,30,0.9)';
      g.fillRect(0, y, uw, bh);
      g.fillStyle = col; g.fillRect(0, y, uw, 1); g.fillRect(0, y + bh - 1, uw, 1);
      g.drawImage(tt, Math.round((uw - tt.width) / 2 + slide * uw * 0.4), y + 7);
    }
  }

  function frame() {
    S.raf = 0;
    if (!S.root || !S.root.isConnected || !S.run) return;
    const t = now();
    if (S.cv.width && S.layer) {
      // 押しっぱなし・先行入力で次の1歩
      if (canStep(t)) {
        const d = S.queued != null ? S.queued : S.held.length ? S.held[S.held.length - 1] : null;
        if (d != null && !S.heldAtMsg[d]) step(d);
        else if (t > S.hero.until + 60) S.streak = 0;
      }
      drawWorld(t);
      drawUi(t);
    }
    S.raf = requestAnimationFrame(frame);
  }
  function startLoop() { if (!S.raf) S.raf = requestAnimationFrame(frame); }

  // ---------------- 画面 ----------------
  UI.screens.explore = function (main, run) {
    if (!S.root) build();
    if (S.run !== run) { S.mapId = null; S.lastMsg = null; S.msg = null; }
    S.menuOpen = false; S.menu.hidden = true; S.mapOpen = false; S.trans = null;
    main.appendChild(S.root);
    layout();
    S.run = run;
    drainWorldFx(run);
    sync(run, null);
    startLoop();
  };
})(globalThis.G);
