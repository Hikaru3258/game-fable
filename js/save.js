/* save.js — localStorage へのセーブ/ロード。run は丸ごと JSON 化できる。
   localStorage が使えない環境 (プライベートモード等) でも例外を外に出さない。 */
(function (G) {
  'use strict';
  const KEY_BASE = 'elementDepths.save.v6.', LAST = 'elementDepths.lastSlot', META = 'elementDepths.meta.v1', SETTINGS = 'elementDepths.settings.v1', RECORDS = 'elementDepths.records.v1';

  function read(key) {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function write(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function validRun(r) {
    return !!r && r.v === G.VERSION && typeof r.seed === 'string' && !!G.DIFF[r.diff] && !!G.STARTER[r.element]
      && Array.isArray(r.deck) && r.deck.every(function (c) { return !!G.CARDS[c.id]; })
      && Array.isArray(r.relics) && r.relics.every(function (id) { return !!G.RELICS[id]; })
      && !!r.world && !!G.MAPS[r.world.map] && typeof r.phase === 'string';
  }

  // v6: セーブスロット 3 つ。冒険は自動でいまのスロットに記録され、メニューから別のスロットにも保存できる
  G.SAVE_SLOTS = 3;
  function key(slot) { return KEY_BASE + (slot || 1); }
  function lastSlot() { const n = read(LAST); return n >= 1 && n <= G.SAVE_SLOTS ? n : 1; }
  G.saveRun = function (run, slot) {
    const sl = slot || run.slot || 1;
    if (slot && slot !== run.slot) { const copy = Object.assign({}, run, { slot: slot }); return write(key(sl), copy); }
    write(LAST, sl);
    return write(key(sl), run);
  };
  /** 壊れたセーブや旧バージョンは null を返す。slot を省くと最後に遊んだスロット */
  G.loadRun = function (slot) { const sl = slot || lastSlot(); const r = read(key(sl)); if (!validRun(r)) return null; r.slot = sl; return r; };
  G.hasSave = function () { for (let i = 1; i <= G.SAVE_SLOTS; i++) if (G.loadRun(i)) return true; return false; };
  G.listSaves = function () {
    const out = [];
    for (let i = 1; i <= G.SAVE_SLOTS; i++) out.push({ slot: i, run: G.loadRun(i) });
    return out;
  };
  G.clearSave = function (slot) { try { localStorage.removeItem(key(slot || lastSlot())); } catch (e) { /* 保存領域なし: 何もしない */ } };
  G.freeSlot = function () { for (let i = 1; i <= G.SAVE_SLOTS; i++) if (!G.loadRun(i)) return i; return null; };

  // ---------------- 図鑑と称号 (セーブをまたいで残る) ----------------
  G.loadMeta = function () { return Object.assign({ cards: {}, enemies: {}, relics: {}, ach: {}, title: null }, read(META) || {}); };
  G.saveMeta = function (m) { return write(META, m); };
  /** 行動のたびに呼ぶ。新しく取った称号を返す */
  G.metaUpdate = function (run) {
    const m = G.loadMeta(), got = [];
    let dirty = false;
    run.deck.concat(run.stash || []).forEach(function (c) { if (!m.cards[c.id] && G.CARDS[c.id] && !G.CARDS[c.id].comp) { m.cards[c.id] = 1; dirty = true; } });
    Object.keys(run.kills || {}).forEach(function (id) { if ((m.enemies[id] || 0) < run.kills[id]) { m.enemies[id] = run.kills[id]; dirty = true; } });
    run.relics.concat(run.bag || []).forEach(function (id) { if (!m.relics[id]) { m.relics[id] = 1; dirty = true; } });
    (G.ACHIEVEMENTS || []).forEach(function (a) {
      if (m.ach[a.id]) return;
      let ok = false; try { ok = a.test(run); } catch (e) { ok = false; }
      if (ok) { m.ach[a.id] = 1; got.push(a); dirty = true; }
    });
    if (dirty) G.saveMeta(m);
    return got;
  };
  G.exportRun = function (run) { return JSON.stringify(run); };
  G.importRun = function (text) {
    try { const r = JSON.parse(text); return validRun(r) ? r : null; } catch (e) { return null; }
  };
  G.loadSettings = function () { return Object.assign({ sfx: 0.6, bgm: 0.5, speed: 1, reduceMotion: false }, read(SETTINGS) || {}); };
  G.saveSettings = function (s) { return write(SETTINGS, s); };
  G.loadRecords = function () { return read(RECORDS) || { runs: 0, wins: { easy: 0, normal: 0, hard: 0 }, best: 0 }; };
  G.saveRecords = function (r) { return write(RECORDS, r); };
})(globalThis.G);
