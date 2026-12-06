/* ui-fx-break.js — v3 の戦闘演出: 弱点の判明・コンボ・シールド割れ・ブレイク・もう1回・立ち直り・乱舞。
   ui-fx.js の演出キューに出来事ごとの再生関数を足す (時間は標準速度の ms。早送り・速度設定は ui-fx.js の wait/anim が面倒を見る)。
   方針 (桜井政博「ゲーム作るには」より):
   - #009 ギュッとしてパッ: コンボは当てるたびに数字が跳ね、節目で褒める (#095)。乱舞は暗転 → 溜め → 一斉に解き放つ。
   - #003/#047 ヒットストップ: ブレイクの瞬間は一拍止めてから判を押す。閃光は白一色にせず明暗を交互に。
   - 何が起きたか分かる速さを守る: カットインは 1 つずつ、文字は読める長さだけ残す。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, PXUI = G.PXUI, Fx = UI.Fx, K = Fx.kit, Combat = UI.Combat;
  const T = Object.assign(K.T, {
    reveal: 180, revealTag: 1000, combo: 50, comboMilestone: 160, shield: 150,
    breakPause: 70, breakStamp: 760, breakWait: 640,
    oneMore: 980, oneMoreWait: 760, recover: 340,
    alloutDim: 220, alloutTitle: 620, alloutDash: 460, alloutSlashGap: 70, alloutTail: 160
  });
  const MILESTONE = [[20, '最高潮！'], [15, '圧巻！'], [10, '見事！'], [5, 'いい調子！']];
  const H = Fx.HANDLERS;
  function wide() { return innerWidth >= 700; }

  // ---------------- 小物 ----------------
  /** 破片: 中心から四方へ飛ぶ小さな四角 (ドット絵らしく角ばったまま) */
  function shards(x, y, colors, n, dist, ms) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, d = dist * (0.6 + Math.random() * 0.5), s = 4 + Math.round(Math.random() * 2) * 2;
      const node = K.addFx(h('i', { class: 'shard', style: { left: x + 'px', top: y + 'px', width: s + 'px', height: s + 'px', background: colors[i % colors.length] } }));
      K.removeLater(node, K.anim(node, [
        { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1 },
        { transform: 'translate(calc(-50% + ' + (Math.cos(a) * d).toFixed(1) + 'px), calc(-50% + ' + (Math.sin(a) * d + d * 0.3).toFixed(1) + 'px)) rotate(' + (Math.random() * 360).toFixed(0) + 'deg)', opacity: 0 }
      ], ms, { easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' }), ms);
    }
  }
  /** 小さな窓の札 (判明・立ち直りなど) */
  function tag(target, nodes, cls, ms) {
    if (!target) return;
    const r = target.getBoundingClientRect();
    const node = K.addFx(h('div', { class: 'fx-tag ' + (cls || ''), style: { left: (r.left + r.width / 2) + 'px', top: (r.top - 6) + 'px' } }, nodes));
    K.keepIn(node, r.left + r.width / 2);
    K.removeLater(node, K.anim(node, [
      { transform: 'translate(-50%, -60%) scale(0.6)', opacity: 0 }, { transform: 'translate(-50%, -100%) scale(1.06)', opacity: 1, offset: 0.12 },
      { transform: 'translate(-50%, -100%) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%, -130%) scale(1)', opacity: 0 }
    ], ms), ms);
  }

  /** 乱舞の斬撃: 敵を横切る属性色の線 */
  Fx.slash = function (fig, color) {
    if (!fig) return;
    const p = K.centerOf(fig), r = fig.getBoundingClientRect(), len = Math.max(140, r.width * 1.8), deg = -25 - Math.random() * 30;
    const node = K.addFx(h('div', { class: 'slash', style: { left: p.x + 'px', top: p.y + 'px', width: len + 'px', '--sc': color, transform: 'translate(-50%, -50%) rotate(' + deg + 'deg)' } }));
    K.removeLater(node, K.anim(node, [
      { transform: 'translate(-50%, -50%) rotate(' + deg + 'deg) scaleX(0)', opacity: 1 },
      { transform: 'translate(-50%, -50%) rotate(' + deg + 'deg) scaleX(1)', opacity: 1, offset: 0.35 },
      { transform: 'translate(-50%, -50%) rotate(' + deg + 'deg) scale(1.05, 0.2)', opacity: 0 }
    ], 300, { easing: 'cubic-bezier(0.5, 0, 0.2, 1)' }), 300);
  };
  /** 乱舞の暗転を明ける */
  Fx.endCinema = function (ctx) {
    if (!ctx || !ctx.dim) return;
    const d = ctx.dim; ctx.dim = null;
    K.removeLater(d, K.anim(d, [{ opacity: 0.55 }, { opacity: 0 }], 260, { fill: 'forwards' }), 260);
  };

  // ---------------- 出来事 ----------------
  H.reveal = async function (e) {
    const v = Combat.view.units[e.who];
    if (!v) return;
    const slot = Combat.revealAff(v.id, e.el, e.aff);
    Sfx.play('reveal');
    if (slot) {
      K.anim(slot, [{ transform: 'scale(2.2)', filter: 'brightness(3)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], 360);
      tag(slot, [PXUI.icon('element', e.el, { size: 14 }), PXUI.label(e.aff === 'weak' ? '弱点発見！' : '耐性あり', { size: 14, color: e.aff === 'weak' ? '#ffd84a' : '#c4d4f0' })],
        'fx-tag--' + e.aff, T.revealTag);
    }
    await K.wait(T.reveal);
  };

  H.combo = async function (e, ctx) {
    if (ctx.dim) Fx.endCinema(ctx);
    const prev = Combat.view.combo || 0, box = Combat.setCombo(e.n, e.mul);
    Sfx.play('comboTick', e.n);
    if (!box) return;
    const k = Math.min(1, e.n / 20);
    K.anim(box, [
      { transform: 'scale(' + (1.35 + k * 0.35) + ') rotate(-3deg)', filter: 'brightness(2.2)' },
      { transform: 'scale(0.94) rotate(0deg)', filter: 'brightness(1.2)', offset: 0.4 },
      { transform: 'scale(1)', filter: 'brightness(1)' }
    ], 300, { easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
    // 節目で褒める (#095)
    const m = MILESTONE.find(function (x) { return prev < x[0] && e.n >= x[0]; });
    if (m) {
      tag(box, PXUI.label(m[1], { size: 16, scale: 2, color: '#fff3b0' }), 'fx-tag--praise', 1100);
      Sfx.play('oneMore');
      await K.wait(T.comboMilestone);
    } else await K.wait(T.combo);
  };

  H.shield = async function (e) {
    const pip = Combat.setPips(e.who, e.n, e.max);
    Sfx.play('shieldCrack');
    if (pip) {
      const p = K.centerOf(pip);
      K.anim(pip, [{ transform: 'scale(1.8)', filter: 'brightness(4)' }, { transform: 'translateX(-2px) scale(1)', offset: 0.4 }, { transform: 'translateX(2px)', offset: 0.7 }, { transform: 'none', filter: 'brightness(1)' }], 260);
      shards(p.x, p.y, ['#ffffff', '#a8d8ff', '#4a7fd0'], 6, 26, 380);
    }
    await K.wait(T.shield);
  };

  H.break = async function (e) {
    const fig = K.figOf(e.who), el = K.unitEl(e.who);
    if (!fig || !el) return;
    // 一拍止めてから判を押す
    await K.wait(T.breakPause);
    Sfx.play('break');
    Combat.setBroken(e.who, true);
    const art = K.shakeOf(e.who);
    K.anim(art, [{ filter: 'brightness(4) saturate(0)' }, { filter: 'brightness(0.4)', offset: 0.2 }, { filter: 'brightness(3)', offset: 0.4 }, { filter: 'brightness(0.6)', offset: 0.6 }, { filter: 'brightness(1)' }], 520, { easing: 'linear' });
    K.strobe('#ff9a3d', 0.55, 420);
    K.shakeScreen(14, 520);
    const p = K.centerOf(fig);
    shards(p.x, p.y, ['#fff0a0', '#ff7a3d', '#ffffff', '#c0242f'], 12, 90, 560);
    const ring = K.addFx(h('div', { class: 'break-ring', style: { left: p.x + 'px', top: p.y + 'px' } }));
    K.removeLater(ring, K.anim(ring, [{ transform: 'translate(-50%, -50%) scale(0.2)', opacity: 1 }, { transform: 'translate(-50%, -50%) scale(2.4)', opacity: 0 }], 460, { easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }), 460);
    const stamp = K.addFx(h('div', { class: 'break-stamp', style: { left: p.x + 'px', top: p.y + 'px' } },
      PXUI.word('BREAK!', Object.assign({ scale: wide() ? 7 : 5, bold: true, shadow: '#000000' }, PXUI.TONE.brk))));
    K.keepIn(stamp, p.x);
    K.removeLater(stamp, K.anim(stamp, [
      { transform: 'translate(-50%, -50%) scale(3) rotate(-14deg)', opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(0.88) rotate(-8deg)', opacity: 1, offset: 0.08 },
      { transform: 'translate(-50%, -50%) scale(1.06) rotate(-8deg)', opacity: 1, offset: 0.14 },
      { transform: 'translate(-50%, -50%) scale(1) rotate(-8deg)', opacity: 1, offset: 0.78 },
      { transform: 'translate(-50%, -62%) scale(1) rotate(-8deg)', opacity: 0 }
    ], T.breakStamp, { easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }), T.breakStamp);
    await K.wait(T.breakWait);
  };

  /** もう1回: 斜めの帯に主人公が飛び込み、文字が叩きつけられる */
  H.oneMore = async function () {
    Sfx.play('oneMore');
    const el = UI.run.element, color = PXUI.EL[el] || PXUI.EL.n;
    const hero = PXUI.hero(el, { scale: wide() ? 6 : 4 });
    const ghost = PXUI.hero(el, { scale: wide() ? 6 : 4, silhouette: '#ffffff' });
    const band = K.addFx(h('div', { class: 'cutin cutin--more', style: { '--cc': color } },
      h('div', { class: 'cutin-lines' }),
      h('div', { class: 'cutin-hero' }, ghost, hero),
      h('div', { class: 'cutin-text' },
        PXUI.label('もう1回！', { size: 16, scale: wide() ? 4 : 3, color: '#fffdf4' }),
        PXUI.label('エネルギー+1　カード+1', { size: 14, color: '#fff3b0' }))));
    const ms = T.oneMore;
    K.removeLater(band, K.anim(band, [
      { transform: 'translateY(-50%) skewY(-6deg) scaleY(0)', opacity: 1 },
      { transform: 'translateY(-50%) skewY(-6deg) scaleY(1)', opacity: 1, offset: 0.1 },
      { transform: 'translateY(-50%) skewY(-6deg) scaleY(1)', opacity: 1, offset: 0.82 },
      { transform: 'translateY(-50%) skewY(-6deg) scaleY(0)', opacity: 1 }
    ], ms, { easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }), ms);
    const hw = UI.$('.cutin-hero', band), tx = UI.$('.cutin-text', band);
    K.anim(hw, [{ transform: 'translateX(-60vw)' }, { transform: 'translateX(0)', offset: 0.22 }, { transform: 'translateX(2vw)', offset: 0.8 }, { transform: 'translateX(70vw)' }], ms, { easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
    K.anim(ghost, [{ opacity: 0.9, transform: 'translateX(-18px)' }, { opacity: 0, transform: 'translateX(-40px)', offset: 0.3 }, { opacity: 0 }], ms);
    K.anim(tx, [{ transform: 'translateX(40vw) scale(1.6)', opacity: 0 }, { transform: 'translateX(40vw) scale(1.6)', opacity: 0, offset: 0.12 },
      { transform: 'translateX(0) scale(0.92)', opacity: 1, offset: 0.24 }, { transform: 'translateX(0) scale(1)', opacity: 1, offset: 0.3 },
      { transform: 'translateX(-1vw) scale(1)', opacity: 1, offset: 0.82 }, { transform: 'translateX(-30vw) scale(1)', opacity: 0 }], ms, { easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
    K.strobe(color, 0.35, 260);
    await K.wait(T.oneMoreWait);
  };

  /** 余波: 倒した敵からあふれたダメージが次の敵へ飛ぶ */
  H.overflow = async function (e) {
    const el = K.unitEl(e.to);
    if (el) tag(UI.$('.enemy-fig', el), PXUI.label('余波 ' + e.n + '！', { size: 14, color: '#ffd84a' }), '', 900);
    Sfx.play('slash');
    await K.wait(160);
  };
  /** 残響: 前のターンのカードがもう一度鳴る */
  H.echo = async function (e) {
    K.banner('残響「' + (G.CARDS[e.id] ? G.CARDS[e.id].name : '') + '」', null, '', 700);
    Sfx.play('power');
    await K.wait(420);
  };
  H.freeze = async function (e) {
    const el = K.unitEl(e.who);
    if (el) tag(UI.$('.enemy-fig', el), PXUI.label('凍結！', { size: 14, color: '#6cd4ff' }), '', 1000);
    Sfx.play('shieldCrack');
    await K.wait(260);
  };
  /** 合体技: 2つの属性の色で名前を出す */
  H.union = async function (e) {
    Sfx.play('oneMore');
    K.strobe(K.elColor(e.a), 0.3, 200);
    K.banner('合体技「' + e.name + '」', e.text, 'banner--pre', 900, '#fff3b0');
    await K.wait(520);
  };
  /** ボスの特殊ルールが発動した */
  H.rule = async function (e) {
    Sfx.play('alert');
    K.banner('「' + e.name + '」', '同じ属性を続けすぎた！', 'banner--ambush', 900, '#ffc0c4');
    await K.wait(480);
  };
  H.coin = async function () { Sfx.play('chestOpen'); await K.wait(120); };
  /** ブレイク中で動けない敵のターン */
  H.stunned = async function (e, ctx) {
    await K.settle(ctx);
    const el = K.unitEl(e.who);
    if (!el) return;
    tag(UI.$('.enemy-fig', el), PXUI.label('ブレイク中…動けない！', { size: 14, color: '#ffd08a' }), '', 1100);
    K.anim(UI.$('.enemy-fig', el), [{ transform: 'rotate(0)' }, { transform: 'rotate(-6deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(0)' }], 420);
    await K.wait(T.recover + 360);
  };
  H.recover = async function (e, ctx) {
    await K.settle(ctx);
    const v = Combat.view.units[e.who], el = K.unitEl(e.who);
    if (!v || !el) return;
    Combat.setBroken(e.who, false);
    Combat.setPips(e.who, e.sh, v.shMax || e.sh);
    UI.$$('.pip', el).forEach(function (p, i) { K.anim(p, [{ transform: 'scale(0)', filter: 'brightness(3)' }, { transform: 'scale(1.3)', offset: 0.6 }, { transform: 'scale(1)', filter: 'brightness(1)' }], 260, { delay: i * 40, fill: 'backwards' }); });
    Sfx.play('recover');
    tag(UI.$('.enemy-fig', el), PXUI.label('立ち直った', { size: 14, color: '#c4d4f0' }), '', 900);
    await K.wait(T.recover);
  };

  /** 乱舞: 暗転 → 題字 → 主人公が駆け抜ける → 全員を斬る (続く hit は ui-fx.js の impact が「乱舞」として描く) */
  H.allout = async function (e, ctx) {
    const el = UI.run.element, color = PXUI.EL[el] || PXUI.EL.n;
    Sfx.play('alloutCharge');
    const dim = ctx.dim = K.addFx(h('div', { class: 'allout-dim', style: { '--cc': color } }));
    K.anim(dim, [{ opacity: 0 }, { opacity: 1 }], T.alloutDim, { fill: 'forwards' });
    await K.wait(T.alloutDim);
    const title = K.addFx(h('div', { class: 'allout-title', style: { '--cc': color } },
      PXUI.label(e.finish ? 'フィニッシュ！' : '乱舞', { size: 16, scale: wide() ? 6 : 4, color: e.finish ? '#ffd84a' : '#fff3b0' }),
      h('small', null, PXUI.word(e.combo + ' HIT', Object.assign({ scale: 2, bold: true }, PXUI.TONE.white)), PXUI.label(e.finish ? '全員ブレイク！　威力2倍！' : 'の勢いで叩き込む！', { size: 14 }))));
    K.removeLater(title, K.anim(title, [
      { transform: 'translate(-50%, -50%) scale(2.2)', opacity: 0, filter: 'brightness(3)' },
      { transform: 'translate(-50%, -50%) scale(0.95)', opacity: 1, filter: 'brightness(1.4)', offset: 0.18 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, filter: 'brightness(1)', offset: 0.75 },
      { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 0 }
    ], T.alloutTitle + T.alloutDash, { easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }), T.alloutTitle + T.alloutDash);
    K.shakeScreen(e.finish ? 10 : 6, e.finish ? 420 : 300);
    await K.wait(T.alloutTitle);
    // 主人公が残像を引いて駆け抜ける
    const lane = K.addFx(h('div', { class: 'allout-lane' }));
    const sc = wide() ? 7 : 5;
    [0.25, 0.5, 1].forEach(function (op, i) {
      const node = op < 1 ? PXUI.hero(el, { scale: sc, silhouette: color }) : PXUI.hero(el, { scale: sc });
      node.style.opacity = String(op);
      lane.appendChild(node);
      K.anim(node, [{ transform: 'translateX(-30vw)' }, { transform: 'translateX(130vw)' }], T.alloutDash, { delay: (2 - i) * -40, easing: 'cubic-bezier(0.7, 0, 0.3, 1)', fill: 'both' });
    });
    K.removeLater(lane, null, T.alloutDash + 200);
    await K.wait(T.alloutDash * 0.5);
    UI.$$('.combat .enemy:not(.is-dead) .enemy-fig').forEach(function (fig) { Fx.slash(fig, color); });
    Sfx.play('slash');
    await K.wait(T.alloutDash * 0.5);
    if (lane.parentNode) lane.parentNode.removeChild(lane);
    Sfx.play('allout');
    K.strobe(color, 0.6, 380);
    K.anim(dim, [{ opacity: 1 }, { opacity: 0.55 }], 200, { fill: 'forwards' });
    await K.wait(T.alloutTail);
  };

  // ターン開始でコンボは 0 に戻る
  const baseTurn = H.turn;
  H.turn = async function (e, ctx) {
    if (e.who === 'p' && Combat.view.combo) Combat.setCombo(0, 1);
    await baseTurn(e, ctx);
  };
})(globalThis.G);
