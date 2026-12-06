/* ui-core.js — UI の土台: DOM ヘルパー、設定、ツールチップ、モーダル、トースト、
   行動の入口 UI.act (G.act → セーブ → 演出 → 再描画)、画面の振り分け UI.render。 */
(function (G) {
  'use strict';
  const Sfx = G.Sfx;
  const UI = G.UI = {
    run: null,            // 進行中のラン (状態の真実)
    view: 'title',        // 'title' | 'game'
    locked: false,        // 演出再生中の入力ロック
    settings: null,
    screens: {}           // phase 名 → 描画関数(main, run)
  };
  const TOAST_MS = 2600;
  const TIP_MARGIN = 8;

  // ---------------- DOM ヘルパー ----------------
  UI.$ = function (sel, root) { return (root || document).querySelector(sel); };
  UI.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /** 要素を作る。attrs: class / text / on* (関数) / style (オブジェクト) / その他は属性。
   *  子は Node・文字列・配列・null を受ける。動的な値は必ず textContent 経由 (innerHTML 不使用)。 */
  UI.h = function (tag, attrs) {
    const el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      const v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') Object.keys(v).forEach(function (p) { el.style.setProperty(p, v[p]); });
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  };
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  UI.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  UI.clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  /** 標準ボタン。o: {label, cls, onClick, disabled, aria, tip, tipTitle, sfx} */
  UI.btn = function (o) {
    return UI.h('button', {
      type: 'button', class: 'btn ' + (o.cls || ''), disabled: !!o.disabled,
      'aria-label': o.aria, 'data-tip': o.tip, 'data-tip-title': o.tipTitle, 'data-act': o.act,
      onclick: function (e) { if (o.sfx !== false) Sfx.play(o.sfx || 'click'); o.onClick(e); }
    }, o.label);
  };

  // ---------------- 設定 ----------------
  UI.loadSettings = function () {
    UI.settings = Object.assign({ muted: false }, G.loadSettings());
    UI.applySettings();
  };
  UI.applySettings = function () {
    const s = UI.settings;
    Sfx.setVolume(s.sfx); Sfx.setMuted(s.muted);
    if (G.Bgm) { G.Bgm.setVolume(s.bgm == null ? 0.5 : s.bgm); G.Bgm.setMuted(s.muted); }
    document.documentElement.dataset.reduce = s.reduceMotion ? '1' : '0';
  };
  UI.saveSettings = function (patch) {
    UI.settings = Object.assign({}, UI.settings, patch);
    UI.applySettings();
    if (!G.saveSettings(UI.settings)) UI.toast('設定を保存できませんでした');
  };
  UI.motionOff = function () {
    return !!UI.settings.reduceMotion || (!!globalThis.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  };

  // ---------------- トースト ----------------
  /** icon は装飾 (aria-hidden の SVG)。意味は text に書く */
  UI.toast = function (text, icon) {
    const box = UI.$('#toast'), t = UI.h('div', { class: 'toast' }, icon || null, UI.h('span', { text: text }));
    box.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, TOAST_MS);
  };

  // ---------------- ツールチップ (ホバー / フォーカス / タップ共通) ----------------
  let tipFor = null;
  function showTip(el) {
    const tip = UI.$('#tip'), text = el.getAttribute('data-tip'), title = el.getAttribute('data-tip-title');
    if (!text && !title) return;
    UI.clear(tip);
    if (title) tip.appendChild(UI.h('b', { text: title }));
    if (text) tip.appendChild(document.createTextNode(text));
    tip.hidden = false; tipFor = el;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight;
    const x = UI.clamp(r.left + r.width / 2 - w / 2, TIP_MARGIN, innerWidth - w - TIP_MARGIN);
    const above = r.top - hh - TIP_MARGIN;
    const y = above >= TIP_MARGIN ? above : Math.min(r.bottom + TIP_MARGIN, innerHeight - hh - TIP_MARGIN);
    tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(Math.max(TIP_MARGIN, y)) + 'px';
  }
  UI.hideTip = function () { UI.$('#tip').hidden = true; tipFor = null; };
  function tipTarget(e) { return e.target instanceof Element ? e.target.closest('[data-tip],[data-tip-title]') : null; }
  // タッチ端末: タップで出す・もう一度タップか数秒で消す。指の下に疑似的なホバーが残って説明が被らないようにする
  const TIP_TOUCH_MS = 3500;
  let lastTouch = 0, tipTimer = 0;
  function touchRecent() { return Date.now() - lastTouch < 900; }
  function initTips() {
    document.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch' || e.pointerType === 'pen') lastTouch = Date.now(); }, true);
    document.addEventListener('touchstart', function () { lastTouch = Date.now(); }, { capture: true, passive: true });
    document.addEventListener('mouseover', function (e) { if (touchRecent()) return; const el = tipTarget(e); if (el && el !== tipFor) showTip(el); });
    document.addEventListener('mouseout', function (e) {
      if (touchRecent()) return;
      if (tipFor && !(e.relatedTarget instanceof Node && tipFor.contains(e.relatedTarget))) UI.hideTip();
    });
    document.addEventListener('focusin', function (e) { const el = tipTarget(e); if (el && el.matches(':focus-visible') && !touchRecent()) showTip(el); });
    document.addEventListener('focusout', function () { if (!touchRecent()) UI.hideTip(); });
    // 押すと何かが起きるボタン (data-act) は説明を消す。説明のためのボタン (レリック・相性など) は説明を出す
    document.addEventListener('click', function (e) {
      const el = tipTarget(e), btn = e.target instanceof Element ? e.target.closest('button') : null;
      const actionBtn = !!btn && (btn.hasAttribute('data-act') || btn.closest('.hand'));
      if (!el || actionBtn || (el === tipFor && touchRecent())) { UI.hideTip(); return; }
      showTip(el);
      clearTimeout(tipTimer);
      if (touchRecent()) tipTimer = setTimeout(UI.hideTip, TIP_TOUCH_MS);
    });
    globalThis.addEventListener('scroll', UI.hideTip, true);
  }

  /** 状態異常の一覧をツールチップ用テキストにする */
  UI.statusTip = function (st) {
    return Object.keys(st).filter(function (k) { return G.STATUS[k]; }).map(function (k) {
      const d = G.STATUS[k];
      return d.name + ' ' + st[k] + '（' + (d.kind === 'buff' ? '強化' : '弱体') + '）\n' + d.desc.replace(/N/g, String(Math.abs(st[k])));
    }).join('\n');
  };

  // ---------------- モーダル ----------------
  const modals = [];
  /** o: {title, body:Node, foot?:Node, wide?, onClose?} → close 関数 */
  UI.modal = function (o) {
    const root = UI.$('#modal-root'), prevFocus = document.activeElement;
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      modals.splice(modals.indexOf(close), 1);
      if (back.parentNode) back.parentNode.removeChild(back);
      if (prevFocus && document.contains(prevFocus) && prevFocus.focus) prevFocus.focus();
      if (o.onClose) o.onClose();
    }
    const closeBtn = UI.btn({ label: G.Icons.ui('close'), cls: 'btn--ghost', aria: '閉じる', sfx: 'back', onClick: close });
    const dlg = UI.h('div', { class: 'modal' + (o.wide ? ' modal--wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title },
      UI.h('div', { class: 'modal-head' }, UI.h('h2', { class: 'modal-title', text: o.title }), closeBtn),
      UI.h('div', { class: 'modal-body' }, o.body),
      o.foot ? UI.h('div', { class: 'modal-foot' }, o.foot) : null);
    const back = UI.h('div', { class: 'modal-back', onclick: function (e) { if (e.target === back) { Sfx.play('back'); close(); } } }, dlg);
    back.addEventListener('keydown', function (e) { if (e.key === 'Tab') trapFocus(e, dlg); });
    root.appendChild(back);
    modals.push(close);
    closeBtn.focus({ preventScroll: true });
    // 埋め込み表示 (iPhone の Claude アプリなど) で画面外に出ないよう、開いたダイアログを見える位置へ
    try { dlg.scrollIntoView({ block: 'nearest' }); } catch (err) { /* 古いブラウザ */ }
    return close;
  };
  function trapFocus(e, dlg) {
    const f = UI.$$('button:not(:disabled), input, textarea, select, [tabindex="0"]', dlg);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  UI.modalOpen = function () { return modals.length > 0; };
  UI.closeTopModal = function () { if (modals.length) { modals[modals.length - 1](); return true; } return false; };
  UI.closeAllModals = function () { while (modals.length) modals[modals.length - 1](); };

  /** 確認ダイアログ。o: {title, text, ok, danger, onOk} */
  UI.confirm = function (o) {
    const close = UI.modal({
      title: o.title,
      body: UI.h('p', { text: o.text }),
      foot: UI.h('div', { class: 'btn-row' },
        UI.btn({ label: 'やめる', cls: 'btn--ghost', sfx: 'back', onClick: function () { close(); } }),
        UI.btn({ label: o.ok, cls: o.danger ? 'btn--danger' : 'btn--primary', act: 'confirm-ok', onClick: function () { close(); o.onOk(); } }))
    });
  };

  // ---------------- 行動の入口 ----------------
  const ACT_SFX = { go: 'step', take: 'takeCard', skip: 'back', choose: 'select', leave: 'step', buy: 'buy', rest: 'heal', smith: 'select', cancel: 'back' };
  let saveWarned = false;

  function recordRun(run, won) {
    const r = G.loadRecords();
    const next = {
      runs: (r.runs || 0) + 1,
      wins: Object.assign({ easy: 0, normal: 0, hard: 0 }, r.wins),
      best: Math.max(r.best || 0, run.act + 1)
    };
    if (won) next.wins[run.diff] = (next.wins[run.diff] || 0) + 1;
    G.saveRecords(next);
    G.clearSave(run.slot);
  }
  UI.recordRun = recordRun;

  function persist(run) {
    // 全滅しても泉からやり直せるので、セーブは消さない (あきらめたときに UI 側で recordRun する)
    if (run.phase === 'victory' && !run.recorded) { run.recorded = 1; const r = G.loadRecords(); G.saveRecords(Object.assign({}, r, { runs: (r.runs || 0) + 1, best: 3 })); }
    if (G.metaUpdate) { const got = G.metaUpdate(run); got.forEach(function (a) { UI.toast('称号「' + a.name + '」を手に入れた！'); }); }
    if (!G.saveRun(run) && !saveWarned) { saveWarned = true; UI.toast('セーブできません（保存領域が使えない環境です）'); }
  }

  /** すべての操作はここを通る。成功で true */
  UI.act = function (a) {
    const run = UI.run;
    if (UI.locked || !run) return false;
    const before = run.phase, pickMode = run.pick ? run.pick.mode : null;
    let ok = false;
    G.fxLog.length = 0;
    try {
      ok = G.act(run, a);
    } catch (err) {
      console.error('G.act で例外', a, err);
      UI.toast('内部エラーが発生しました: ' + (err && err.message ? err.message : err));
    }
    const fx = G.fxLog.slice();
    G.fxLog.length = 0;
    if (!ok) { Sfx.play('error'); return false; }
    persist(run);
    // 探索中の1歩・調べるは画面を作り直さず、探索画面だけを更新する (戦闘への切り替え演出もここ)
    if (before === 'explore' && UI.Explore && UI.Explore.afterAct(run, a)) return true;
    if (before === 'combat') {
      UI.Fx.play(fx, a).then(function () { UI.render(); });
    } else {
      Sfx.play(a.t === 'pick' ? ({ upgrade: 'upgrade', remove: 'remove', dupe: 'takeCard' })[pickMode] : ACT_SFX[a.t]);
      UI.render();
      if (run.phase === 'combat') UI.Fx.intro(run);
    }
    return true;
  };

  // ---------------- 画面の振り分け ----------------
  let lastKey = '';
  UI.render = function () {
    const main = UI.$('#main'), hud = UI.$('#hud'), run = UI.run;
    UI.hideTip();
    if (UI.Combat) UI.Combat.hidePreview();
    const key = UI.view === 'title' || !run ? 'title' : run.phase + ':' + run.world.map + ':' + run.act;
    const keepScroll = key === lastKey ? main.scrollTop : 0;
    UI.clear(main);
    document.body.dataset.view = UI.view === 'title' || !run ? 'title' : run.phase;
    if (UI.view === 'title' || !run) {
      hud.hidden = true;
      document.documentElement.style.setProperty('--accent', 'var(--el-n)');
      UI.Title.render(main);
    } else {
      hud.hidden = false;
      document.body.dataset.act = String(run.act);
      document.documentElement.style.setProperty('--accent', 'var(--el-' + run.element + ')');
      UI.Hud.render(hud, run);
      const fn = UI.screens[run.phase];
      if (fn) fn(main, run);
      else main.appendChild(UI.h('p', { class: 'screen', text: '不明な画面です: ' + run.phase }));
    }
    if (key === lastKey) main.scrollTop = keepScroll;
    if (UI.Combat && (!run || run.phase !== 'combat')) UI.Combat.prevHand = [];
    if (key !== lastKey && !UI.modalOpen() && document.activeElement !== main) main.focus({ preventScroll: true });
    lastKey = key;
  };

  UI.toTitle = function () {
    UI.closeAllModals();
    UI.view = 'title'; UI.run = null; UI.Title.mode = 'menu';
    UI.render();
  };
  UI.startRun = function (run) {
    UI.closeAllModals();
    UI.run = run; UI.view = 'game';
    persist(run);
    UI.render();
  };

  UI.initCore = function () {
    G.logFx = true;
    UI.loadSettings();
    initTips();
    // 属性色を G.ELEMENTS からトークンへ
    Object.keys(G.ELEMENTS).forEach(function (k) { document.documentElement.style.setProperty('--el-' + k, G.ELEMENTS[k].color); });
    const unlock = function () { Sfx.unlock(); if (G.Bgm) G.Bgm.unlock(); };
    // タッチ端末では pointerdown はユーザー操作扱いにならないため、離した瞬間(pointerup/touchend/click)でも解除する
    ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, unlock, true);
    });
    // 画面を離れて戻ったとき(iOSは 'interrupted' で止まる)に再開
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { Sfx.unlock(); if (G.Bgm) G.Bgm.unlock(); } });
  };
})(globalThis.G);
