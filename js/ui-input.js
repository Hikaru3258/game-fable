/* ui-input.js — 入力 (タップ/クリックとキーボード)。
   戦闘: カードを選ぶ → 対象が必要なら敵を選ぶ / 不要ならもう一度選ぶ・「使う」 → UI.act。Q で乱舞。
   探索: 矢印/WASD で歩く (押しっぱなしで歩き続ける)、Z/Enter/Space で調べる・決定、X/Esc で戻る・メニュー、M で地図。
         実際の処理は UI.Explore (ui-explore.js)。十字ボタン・A/B ボタンも同じ入口を使う。 */
(function (G) {
  'use strict';
  const UI = G.UI, Sfx = G.Sfx;
  const Input = UI.Input = { sel: null, tgt: null };   // sel: 選択中カードの uid / tgt: キーボードで狙っている敵 uid

  function combat() { return UI.run && UI.view === 'game' && UI.run.phase === 'combat' ? UI.run.combat : null; }
  function handIndex(c, uid) { for (let i = 0; i < c.hand.length; i++) if (c.hand[i].uid === uid) return i; return -1; }
  function alive(c) { return G.aliveEnemies(c); }
  function cardEl(uid) { return UI.$('.hand .card[data-uid="' + uid + '"]'); }

  Input.reset = function () { Input.sel = null; Input.tgt = null; };

  /** 選択状態を DOM に反映する (全面再描画はしない) */
  Input.refresh = function () {
    const c = combat(), root = UI.$('.combat');
    if (!c || !root) return;
    const i = Input.sel == null ? -1 : handIndex(c, Input.sel);
    if (i < 0) Input.reset();
    const inst = i >= 0 ? c.hand[i] : null, def = inst ? G.cardDef(inst) : null;
    const playable = i >= 0 && G.canPlay(c, i), targeting = playable && def.target && alive(c).length > 1;
    UI.$$('.hand .card', root).forEach(function (el) { el.classList.toggle('is-sel', inst != null && el.getAttribute('data-uid') === String(inst.uid)); });
    root.classList.toggle('is-targeting', !!targeting);
    UI.$$('.enemy', root).forEach(function (el) { el.classList.toggle('is-target', !!targeting && el.getAttribute('data-uid') === String(Input.tgt)); });
    if (!inst) { UI.Combat.hidePreview(); return; }
    const el = cardEl(inst.uid);
    let action;
    if (!playable) action = { hint: def.unplayable ? 'このカードは使用できない' : 'エネルギーが足りない', bad: true };
    else if (targeting) action = { hint: '対象の敵をタップ' };
    else action = { use: function () { Input.confirm(); } };
    if (el) UI.Combat.showPreview(el, inst, action);
  };

  Input.deselect = function () {
    if (Input.sel == null) return;
    Input.reset(); Sfx.play('back'); Input.refresh();
  };

  function play(i, target) {
    Input.reset();
    UI.Combat.hidePreview();
    return UI.act(target != null ? { t: 'play', i: i, target: target } : { t: 'play', i: i });
  }

  Input.clickCard = function (uid) {
    const c = combat();
    if (!c || UI.locked) return;
    const i = handIndex(c, uid);
    if (i < 0) return;
    if (Input.sel === uid) { Input.confirm(); return; }
    Input.sel = uid; Input.tgt = null;
    if (G.canPlay(c, i)) Sfx.play('select');
    else {
      Sfx.play('error');
      const el = cardEl(uid);
      if (el) { el.classList.remove('is-nope'); void el.offsetWidth; el.classList.add('is-nope'); }
    }
    Input.refresh();
  };

  /** 選択中のカードを使う (対象が要るのに決まっていなければ何もしない) */
  Input.confirm = function () {
    const c = combat();
    if (!c || UI.locked || Input.sel == null) return;
    const i = handIndex(c, Input.sel);
    if (i < 0 || !G.canPlay(c, i)) { Sfx.play('error'); return; }
    const def = G.cardDef(c.hand[i]), a = alive(c);
    if (!def.target) { play(i, null); return; }
    if (a.length === 1) { play(i, a[0].uid); return; }
    if (Input.tgt != null && a.some(function (e) { return e.uid === Input.tgt; })) { play(i, Input.tgt); return; }
    UI.toast('対象の敵を選んでください');
  };

  Input.clickEnemy = function (uid) {
    const c = combat();
    if (!c || UI.locked || Input.sel == null) return;
    const i = handIndex(c, Input.sel);
    if (i < 0 || !G.canPlay(c, i)) return;
    play(i, G.cardDef(c.hand[i]).target ? uid : null);
  };

  Input.endTurn = function () {
    if (!combat() || UI.locked) return;
    Input.reset(); UI.Combat.hidePreview();
    Sfx.play('turnEnd');
    UI.act({ t: 'end' });
  };

  function cycleTarget(dir) {
    const c = combat(), a = alive(c);
    if (!a.length) return;
    const cur = a.map(function (e) { return e.uid; }).indexOf(Input.tgt);
    Input.tgt = a[(cur < 0 ? (dir > 0 ? 0 : a.length - 1) : cur + dir + a.length) % a.length].uid;
    Sfx.play('click');
    Input.refresh();
  }

  function selectByNumber(n) {
    const c = combat(), i = n === 0 ? 9 : n - 1;
    if (!c.hand[i]) return;
    if (Input.sel === c.hand[i].uid) { Input.confirm(); return; }
    Input.clickCard(c.hand[i].uid);
    // 対象が必要なら最初の敵を仮の対象にする (Enter ですぐ使える)
    const def = G.cardDef(c.hand[i]);
    if (def.target && G.canPlay(c, i)) { Input.tgt = alive(c)[0].uid; Input.refresh(); }
  }

  function typing(e) {
    const t = e.target;
    return t instanceof Element && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  }

  // ---------------- 探索 ----------------
  const DIR_KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3, W: 0, D: 1, S: 2, A: 3 };
  const CONFIRM_KEYS = { z: 1, Z: 1, Enter: 1, ' ': 1 };
  const CANCEL_KEYS = { x: 1, X: 1, Escape: 1 };
  function exploring() { return !!(UI.Explore && UI.Explore.active()); }

  /** 探索中のキー。処理したら true */
  function onExploreKey(e) {
    if (!exploring() || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (UI.modalOpen()) return false;            // モーダル (デッキ一覧など) はそちらの操作を優先
    const d = DIR_KEYS[e.key];
    if (d != null) {
      e.preventDefault();
      if (!e.repeat) UI.Explore.press(d);       // 押しっぱなしは Explore 側で歩き続ける
      return true;
    }
    if (CONFIRM_KEYS[e.key]) {
      // メニューのボタンにフォーカスがあるときの Enter/Space はボタン自身のクリックに任せる
      if (UI.Explore.menuOpen() && (e.key === 'Enter' || e.key === ' ')) return true;
      e.preventDefault();
      if (!e.repeat) UI.Explore.confirm();
      return true;
    }
    if (CANCEL_KEYS[e.key]) { e.preventDefault(); if (!e.repeat) UI.Explore.cancel(); return true; }
    if (e.key === 'm' || e.key === 'M') { e.preventDefault(); if (!e.repeat) UI.Explore.toggleMap(); return true; }
    return false;
  }
  function onKeyUp(e) {
    const d = DIR_KEYS[e.key];
    if (d != null && UI.Explore) UI.Explore.release(d);
  }

  function onKey(e) {
    if (onExploreKey(e)) return;
    if (e.key === 'Escape') {
      if (UI.closeTopModal()) { e.preventDefault(); return; }
      UI.hideTip();
      if (combat()) Input.deselect();
      return;
    }
    const c = combat();
    if (!c || UI.modalOpen() || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (UI.locked) { if (e.key === 'Tab' && Input.sel != null) e.preventDefault(); return; }
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); selectByNumber(Number(e.key)); return; }
    if (e.key === 'e' || e.key === 'E') { e.preventDefault(); Input.endTurn(); return; }
    if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); if (UI.Combat && UI.Combat.tryAllOut) UI.Combat.tryAllOut(); return; }
    if (Input.sel == null) return;
    const i = handIndex(c, Input.sel), needsTarget = i >= 0 && G.cardDef(c.hand[i]).target && alive(c).length > 1;
    if (e.key === 'Enter') { e.preventDefault(); Input.confirm(); }
    else if (needsTarget && (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey))) { e.preventDefault(); cycleTarget(1); }
    else if (needsTarget && (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey))) { e.preventDefault(); cycleTarget(-1); }
  }

  Input.init = function () {
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);
  };
})(globalThis.G);
