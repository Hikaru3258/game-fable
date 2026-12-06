/* ui-fx.js — 演出キュー。G.fxLog の出来事を、行動前の画面 (古い DOM) の上で 1 つずつ順に見せる。
   方針 (桜井政博「ゲーム作るには」より):
   - 全体を予算に押し込めない。「1 つの出来事を確実に見せる最低時間」を出来事ごとに持つ。待たせるのは見せるべき出来事だけ。
   - 攻撃は「行動名 → 構え(溜め) → 一瞬で踏み込む → ヒットストップ → 余韻・戻り」。止める長さはダメージに比例。
   - 揺れは大→小に収束、少しランダム。小さい揺れは縦だけ、大きい揺れは横も。
   - クリック / タップ / キー入力で残りを早送りできる (待たされるストレスを残さない)。
   再生が終わったら呼び出し側 (UI.act) が run から全面再描画して帳尻を合わせるので、ここでの DOM 書き換えは見た目の途中経過。
   動かすのは transform / opacity / filter のみ。時間はすべて「標準速度での ms」で書き、速度設定と早送りは再生倍率でかける。
   v3: 数字・見出しはドット文字 (px-ui.js)。弱点・耐性の表示はここ (impact)、ブレイク・もう1回・コンボ・乱舞などのカットインは ui-fx-break.js。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, Icons = G.Icons, PXUI = G.PXUI;
  const Fx = UI.Fx = {};

  // ---------------- 標準速度での長さ (ms) ----------------
  const T = {
    cardFly: 260, cardHit: 200, ultRise: 300, ultHold: 520, ultFly: 150,
    windup: 480, buffUp: 520, lunge: 90, reLungeBack: 80, reLunge: 80, recover: 280, betweenEnemies: 420, moveTag: 1600, enemyHold: 520,
    afterHit: 110, afterBlocked: 150, stopMin: 60, stopMax: 220, stopPer: 5, stopBig: [0, 260, 310, 350], recoil: 170,
    block: 170, st: 110, stOff: 80, heal: 200, draw: 35, shuffle: 160, addCard: 240, exhaust: 60, power: 220, energy: 140,
    die: 300, bossDie: 760, killStop: 110, relic: 220, discardHand: 220,
    bannerEnemy: 800, bannerEnemyWait: 620, bannerTurn: 640, bannerTurnWait: 320, win: 1000, winWait: 700, lose: 400, tail: 100, ffwHintAfter: 700,
    weakStop: 80, affTag: 900, alloutHit: 170
  };
  const FFW_RATE = 5;          // 早送り中の再生倍率 (速度設定にさらに掛ける)
  const HEAVY_HIT = 15;        // これ以上は重い音・横揺れ
  const TIER_AT = [G.BIG_HIT || 30, 60, 100];   // 大ダメージの段階
  const TIER_LABEL = ['', '会心！', '超絶！！', '極大！！！'];
  const TIER_SCALE = [0, 7, 8, 10];        // 大ダメージの数字の拡大率 (ドット文字)
  const POP_RISE = 46, POP_MS = 760, BIGPOP_MS = 1150;
  const ST_OWNER_SELF = 'あなた';
  const KIND_WIN = { boss: 'ボス撃破！', elite: '強敵撃破！' };
  const WIN_SUB = ['見事な勝利', '鮮やかな勝利', '完勝'];

  let playing = false, ffw = false, hint = null;
  const live = new Set();

  function rate() { return (UI.settings.speed || 1) * (ffw ? FFW_RATE : 1); }
  /** 標準速度の ms だけ待つ。途中で早送りになったら残りも早く進む */
  function wait(ms) {
    return new Promise(function (res) {
      if (!(ms > 0)) { res(); return; }
      let left = ms, last = performance.now();
      (function tick() {
        const now = performance.now();
        left -= (now - last) * rate(); last = now;
        if (left <= 0) res(); else setTimeout(tick, Math.min(16, left / rate()));
      })();
    });
  }
  function layer() { return UI.$('#fx-layer'); }
  function unitEl(uid) { return UI.$('.combat .unit[data-uid="' + uid + '"]'); }
  function shown(el) { return el && el.getClientRects().length ? el : null; }
  /** 数字や揺れを当てる場所。狭い画面ではアバターが無いので HP バーを使う */
  function figOf(uid) { const el = unitEl(uid); return el ? (UI.$('.enemy-fig', el) || shown(UI.$('.avatar', el)) || UI.$('.unit-hp', el) || el) : null; }
  function poseOf(uid) { const el = unitEl(uid); return el ? (UI.$('.enemy-pose', el) || shown(UI.$('.avatar', el))) : null; }
  function shakeOf(uid) { const el = unitEl(uid); return el ? (UI.$('.enemy-shake', el) || shown(UI.$('.avatar', el)) || UI.$('.unit-hp', el)) : null; }
  function centerOf(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function elColor(el) { return el === 'n' || !Icons.COLORS[el] ? Icons.COLORS.gold : Icons.COLORS[el]; }

  function anim(el, frames, ms, opts) {
    if (!el || !el.animate) return null;
    const a = el.animate(frames, Object.assign({ duration: Math.max(1, ms), easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }, opts || {}));
    a.playbackRate = rate();
    live.add(a);
    const drop = function () { live.delete(a); };
    a.addEventListener('finish', drop); a.addEventListener('cancel', drop);
    return a;
  }
  function removeLater(el, a, ms) {
    const kill = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    if (a) { a.addEventListener('finish', kill); a.addEventListener('cancel', kill); }
    setTimeout(kill, ms / (UI.settings.speed || 1) + 400);   // タブが裏にいて finish が来ない場合の保険
  }
  function addFx(node) { layer().appendChild(node); return node; }
  /** 中央寄せ (translate(-50%)) の演出を、画面の左右からはみ出さないよう寄せる */
  function keepIn(node, x) {
    const w = node.offsetWidth, m = 6;
    node.style.left = (w + m * 2 >= innerWidth ? innerWidth / 2 : UI.clamp(x, w / 2 + m, innerWidth - w / 2 - m)) + 'px';
    return node;
  }

  // ---------------- 姿勢 (構え・踏み込み・戻り) ----------------
  const REST = 'translate(0px, 0px) scale(1, 1) rotate(0deg)';
  function pose(el, to, ms, easing) {
    if (!el) return;
    const from = el.__pose || REST;
    if (el.__poseAnim) el.__poseAnim.cancel();
    el.__pose = to;
    el.__poseAnim = anim(el, [{ transform: from }, { transform: to }], ms, { fill: 'forwards', easing: easing || 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }
  function poseRest(el, ms) {
    if (!el || !el.__pose) return;
    pose(el, REST, ms, 'cubic-bezier(0.34, 1.4, 0.64, 1)');
    const a = el.__poseAnim;
    el.__pose = null;
    if (a) a.addEventListener('finish', function () { if (el.__poseAnim === a) { a.cancel(); el.__poseAnim = null; } });
  }

  // ---------------- 揺れ・閃光・ヒットマーク ----------------
  /** 大→小に収束する揺れ。xy=false なら縦だけ */
  function shakeFrames(amp, n, xy, flash) {
    const f = [];
    for (let i = 0; i <= n; i++) {
      const k = i === n ? 0 : Math.pow(1 - i / n, 1.6), s = i % 2 ? 1 : -1;
      const x = xy ? s * amp * k * (0.6 + Math.random() * 0.4) : 0;
      const y = xy ? (Math.random() - 0.5) * amp * k * 0.8 : s * amp * k * (0.7 + Math.random() * 0.3);
      const fr = { transform: 'translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px)' };
      if (flash) fr.filter = 'brightness(' + (i === 0 ? flash : i === 1 ? 1 + (flash - 1) * 0.5 : 1) + ')';
      f.push(fr);
    }
    return f;
  }
  function shake(el, amp, ms, xy, flash) { return anim(el, shakeFrames(amp, Math.max(4, Math.round(ms / 28)), xy, flash), ms, { easing: 'linear' }); }
  function shakeScreen(amp, ms) { shake(UI.$('.combat'), amp, ms, true); }

  /** 明暗を交互に挟む閃光 (白一色にしない)。tint: 明るい側の色 */
  function strobe(tint, strength, ms) {
    const lite = addFx(h('div', { class: 'strobe', style: { background: tint } })), dark = addFx(h('div', { class: 'strobe strobe--dark' }));
    removeLater(lite, anim(lite, [{ opacity: strength }, { opacity: 0, offset: 0.22 }, { opacity: strength * 0.55, offset: 0.44 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], ms, { easing: 'linear' }), ms);
    removeLater(dark, anim(dark, [{ opacity: 0 }, { opacity: strength * 0.7, offset: 0.24 }, { opacity: 0, offset: 0.42 }, { opacity: strength * 0.4, offset: 0.64 }, { opacity: 0 }], ms, { easing: 'linear' }), ms);
  }
  function edgeFlash(cls, ms) {
    const f = addFx(h('div', { class: 'flash ' + (cls || '') }));
    removeLater(f, anim(f, [{ opacity: 0.95 }, { opacity: 0 }], ms), ms);
  }

  /** 当たった位置のヒットマーク。tier 0 = 小さな火花、1〜3 = 衝撃波リング + 放射線 (敵を隠しすぎないよう早めに消す) */
  function hitMark(target, tier, color) {
    if (!target) return;
    const p = centerOf(target), size = tier ? 90 + tier * 30 : 54;
    const box = addFx(h('div', { class: 'hitmark' + (tier ? ' hitmark--big' : ''), style: { left: p.x + 'px', top: p.y + 'px', width: size + 'px', height: size + 'px', '--hc': color } }));
    const burst = h('div', { class: 'hm-burst' }), ring = h('div', { class: 'hm-ring' });
    box.appendChild(burst); box.appendChild(ring);
    const rot = Math.round(Math.random() * 40);
    anim(burst, [{ transform: 'rotate(' + rot + 'deg) scale(0.35)', opacity: 1 }, { transform: 'rotate(' + rot + 'deg) scale(1.1)', opacity: 0.9, offset: 0.4 }, { transform: 'rotate(' + rot + 'deg) scale(1.3)', opacity: 0 }], tier ? 300 : 200, { easing: 'ease-out' });
    const ms = tier ? 420 : 240;
    removeLater(box, anim(ring, [{ transform: 'scale(0.2)', opacity: 1 }, { transform: 'scale(' + (tier ? 2.2 : 1.3) + ')', opacity: 0 }], ms, { easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }), ms);
    if (tier >= 2) {
      const ring2 = h('div', { class: 'hm-ring hm-ring--2' });
      box.appendChild(ring2);
      anim(ring2, [{ transform: 'scale(0.1)', opacity: 0 }, { transform: 'scale(0.4)', opacity: 1, offset: 0.25 }, { transform: 'scale(' + (1.6 + tier * 0.3) + ')', opacity: 0 }], ms + 80, { easing: 'ease-out' });
    }
  }

  // ---------------- 文字 ----------------
  /** 浮き上がって消える数字・文字。content は文字列か Node の配列 */
  function pop(uid, content, cls, scale) {
    const el = figOf(uid);
    if (!el) return;
    const p = centerOf(el), jx = (Math.random() - 0.5) * 36;
    const node = addFx(h('div', { class: 'pop ' + cls, style: { left: (p.x + jx) + 'px', top: (p.y - 6) + 'px', '--ps': String(scale || 1) } }, content));
    removeLater(node, anim(node, [
      { transform: 'translate(-50%, -50%) scale(0.5)', opacity: 0 },
      { transform: 'translate(-50%, -90%) scale(1.25)', opacity: 1, offset: 0.16 },
      { transform: 'translate(-50%, calc(-50% - ' + POP_RISE + 'px)) scale(1)', opacity: 1, offset: 0.72 },
      { transform: 'translate(-50%, calc(-50% - ' + (POP_RISE + 18) + 'px)) scale(0.9)', opacity: 0 }
    ], POP_MS), POP_MS);
  }
  /** 大ダメージの数字: 少し遅れて「ドン」と出る。属性色・2〜3 倍の大きさ・段階の見出し・オーバーキル */
  function bigPop(uid, n, tier, color, label, overkill) {
    const el = figOf(uid);
    if (!el) return;
    const p = centerOf(el);
    const sc = Math.max(4, TIER_SCALE[tier] - (innerWidth < 600 ? 2 : 0));
    const node = addFx(h('div', { class: 'bigpop tier-' + tier + (uid === 0 ? ' is-hurt' : ''), style: { left: p.x + 'px', top: Math.max(80, p.y - el.getBoundingClientRect().height * 0.25) + 'px', '--bc': color } },
      h('span', { class: 'bigpop-label' }, PXUI.label(label, { size: 16, scale: 2, color: color })),
      h('span', { class: 'bigpop-num' }, PXUI.word(String(n), Object.assign({ scale: sc, bold: true, shadow: '#000000' }, uid === 0 ? PXUI.TONE.red : tier >= 3 ? PXUI.TONE.brk : tier >= 2 ? PXUI.TONE.weak : PXUI.TONE.white))),
      overkill ? h('span', { class: 'bigpop-ok' }, PXUI.label('オーバーキル +' + overkill, { size: 14, color: '#2a1400', shadow: null })) : null));
    keepIn(node, p.x);
    removeLater(node, anim(node, [
      { transform: 'translate(-50%, -50%) scale(2.6)', opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(0.92)', opacity: 1, offset: 0.1 },
      { transform: 'translate(-50%, -50%) scale(1.04)', opacity: 1, offset: 0.16 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.7 },
      { transform: 'translate(-50%, calc(-50% - 30px)) scale(0.96)', opacity: 0 }
    ], BIGPOP_MS, { delay: 70, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }), BIGPOP_MS + 70);
  }
  function stIcon(k) { return PXUI.icon('status', k, { size: 16 }); }
  /** ダメージ・回復の数字 (ドット文字)。重さを出すため、大きいほど拡大率も上げる */
  function numWord(str, tone, n) { return PXUI.word(str, Object.assign({ scale: n >= 20 ? 4 : 3, bold: true }, PXUI.TONE[tone])); }
  function bannerScale() { return innerWidth >= 700 ? 3 : 2; }

  /** 表示用の値 (view) を書き換え、HP バーとブロックに反映する */
  function syncUnit(uid) {
    const v = UI.Combat.view.units[uid], el = unitEl(uid);
    if (!v || !el) return;
    const r = v.maxHp > 0 ? UI.clamp(v.hp / v.maxHp, 0, 1) : 0;
    const fill = UI.$('.bar-fill', el), ghost = UI.$('.bar-ghost', el), text = UI.$('.bar-text', el), badge = UI.$('.block-badge', el), bar = UI.$('.bar', el);
    if (fill) fill.style.transform = 'scaleX(' + r + ')';
    if (ghost) ghost.style.transform = 'scaleX(' + r + ')';
    if (text) text.textContent = v.hp + '/' + v.maxHp;
    if (badge) { const t = UI.$('.block-num', badge); if (t) t.textContent = String(v.block); badge.setAttribute('data-n', String(v.block)); }
    if (bar) bar.classList.toggle('has-block', v.block > 0);
    if (uid === 0) UI.Hud.setHp(v.hp, v.maxHp);
  }

  function banner(text, sub, cls, ms, color) {
    const node = addFx(h('div', { class: 'banner ' + (cls || '') },
      h('span', { class: 'banner-text' }, PXUI.label(text, { size: 16, scale: bannerScale(), color: color || '#fffdf4' })),
      sub ? h('small', null, PXUI.label(sub, { size: 14, color: '#f2c14e' })) : null));
    removeLater(node, anim(node, [
      { opacity: 0, transform: 'translateX(-5%) scaleY(0.6)' },
      { opacity: 1, transform: 'translateX(0) scaleY(1)', offset: 0.14 },
      { opacity: 1, transform: 'translateX(0) scaleY(1)', offset: 0.8 },
      { opacity: 0, transform: 'translateX(4%) scaleY(0.9)' }
    ], ms), ms);
  }
  function pulsePile(key) {
    const el = UI.$('.pile[data-pile="' + key + '"]');
    if (!el) return;
    el.classList.remove('is-pulse'); void el.offsetWidth; el.classList.add('is-pulse');
  }
  function setEnergy(n) {
    const num = UI.$('#energy-num'), orb = UI.$('.energy');
    if (num) num.textContent = String(n);
    if (orb) orb.classList.toggle('is-empty', n <= 0);
  }
  function tierOf(e) {
    if (e.kind === 'lose' || (!e.big && e.n < TIER_AT[0])) return 0;   // 自分で払った HP は大ダメージ扱いしない
    return e.n >= TIER_AT[2] ? 3 : e.n >= TIER_AT[1] ? 2 : 1;
  }

  // ---------------- 攻撃者の段取り ----------------
  /** 直後に同じ攻撃者の攻撃が続くか (多段攻撃なら踏み込んだまま次を打つ) */
  function moreHitsFrom(events, i, uid) {
    for (let j = i + 1; j < events.length; j++) {
      const x = events[j];
      if (x.t === 'hit' && x.kind === 'atk' && x.src === uid) return true;
      if ((x.t === 'hit' && x.kind === 'thorns') || x.t === 'die' || x.t === 'relic' || (x.t === 'heal' && x.who === 0)) continue;
      return false;
    }
    return false;
  }
  async function settle(ctx) {
    const a = ctx.atk;
    ctx.atk = null;
    // 敵が1体動き終えたら、何が起きたかを読める間を置いてから次へ
    if (ctx.actor) {
      const el = ctx.actor; ctx.actor = null;
      await wait(T.enemyHold);
      el.classList.remove('is-acting');
      const box = UI.$('.combat .enemies'); if (box) box.classList.remove('has-actor');
    }
    if (ctx.tag) { const tag = ctx.tag; ctx.tag = null; removeLater(tag, anim(tag, [{ opacity: 1 }, { opacity: 0 }], 200), 200); }
    if (a && a.el && a.el.__pose) { poseRest(a.el, T.recover); await wait(T.recover * 0.7); }
  }
  function lungeTo(el, targetUid, depth) {
    const tgt = figOf(targetUid);
    if (!el || !tgt) return;
    const a = centerOf(el), b = centerOf(tgt), dx = b.x - a.x, dy = b.y - a.y, d = Math.max(1, Math.hypot(dx, dy)), m = Math.min(d * 0.32, 74) * depth;
    pose(el, 'translate(' + (dx / d * m).toFixed(1) + 'px, ' + (dy / d * m).toFixed(1) + 'px) scale(1.16, 1.16) rotate(0deg)', T.lunge, 'cubic-bezier(0.5, 0, 0.9, 0.5)');
  }

  // ---------------- 1 発の着弾 ----------------
  async function impact(e, ctx, events, i) {
    const view = UI.Combat.view, v = view.units[e.who];
    if (!v) return;
    const hpBefore = v.hp;
    v.block = Math.max(0, v.block - e.blocked);
    v.hp = Math.max(0, v.hp - e.n);
    syncUnit(e.who);
    const target = shakeOf(e.who), src = e.src != null ? shakeOf(e.src) : null, fig = figOf(e.who);
    if (e.n <= 0) {
      Sfx.play(e.blocked > 0 ? 'blocked' : 'block');
      pop(e.who, [PXUI.icon('ui', 'block', { size: 16, color: '#9cc9ff' }), numWord(String(e.blocked > 0 ? e.blocked : 0), 'block', 0)], 'pop--blocked');
      shake(target, 3, 140, false, 1.6);
      await wait(T.afterBlocked);
      return;
    }
    const allout = e.kind === 'allout', aff = e.aff || null;
    const tier = allout ? Math.max(2, tierOf(e)) : tierOf(e), hurt = e.who === 0;
    const stop = (allout ? T.alloutHit : tier ? T.stopBig[tier] : UI.clamp(T.stopMin + e.n * T.stopPer, T.stopMin, T.stopMax)) + (aff === 'weak' ? T.weakStop : 0);
    const xy = tier > 0 || e.n >= HEAVY_HIT || aff === 'weak';
    const color = hurt ? Icons.COLORS.red : allout ? elColor(UI.run.element) : e.kind === 'burn' ? Icons.COLORS.fire : e.kind === 'bolt' ? Icons.COLORS.storm : ctx.card ? elColor(ctx.card.el) : Icons.COLORS.red;
    // 相性: 弱点は「WEAK!」と高い音、耐性は「RESIST」と鈍い音 (数字より先に目に入る位置)
    if (aff) affTag(e.who, aff);
    // 音
    if (aff === 'weak') Sfx.play('weak'); else if (aff === 'res') Sfx.play('resist');
    if (allout) Sfx.play('slash');
    if (tier >= 2) Sfx.play('bigHit2'); else if (tier === 1) Sfx.play('bigHit');
    else if (e.kind === 'burn') Sfx.play('burn'); else if (e.kind === 'bolt') Sfx.play('bolt');
    else Sfx.play(hurt ? (e.n >= HEAVY_HIT ? 'heavy' : 'hurt') : e.n >= HEAVY_HIT ? 'heavy' : 'hit');
    // 止め + 揺れ (受けた側は大きく、与えた側は小さく)
    const amp = (tier ? 10 + tier * 4 : Math.min(12, 3 + e.n * 0.45)) * (aff === 'res' ? 0.5 : aff === 'weak' ? 1.3 : 1);
    shake(target, amp, stop + 140, xy, tier ? 3.2 : 2.4);
    if (src && src !== target) shake(src, Math.max(1.5, amp * 0.3), stop, false);
    hitMark(fig, tier, color);
    if (allout && Fx.slash) Fx.slash(fig, color);
    // 数字
    if (tier) {
      const overkill = !hurt && hpBefore > 0 && e.n - hpBefore >= Math.max(15, hpBefore) ? e.n - hpBefore : 0;
      bigPop(e.who, e.n, tier, color, hurt ? '痛恨！' : allout ? '乱舞' : TIER_LABEL[tier], overkill);
    } else {
      const cls = e.kind === 'burn' ? 'pop--burn' : e.kind === 'bolt' ? 'pop--bolt' : hurt ? 'pop--hurt' : 'pop--dmg';
      const tone = hurt ? 'red' : e.kind === 'burn' ? 'brk' : e.kind === 'bolt' ? 'weak' : aff === 'weak' ? 'weak' : aff === 'res' ? 'res' : 'white';
      pop(e.who, numWord(String(e.n), tone, e.n), cls, 1);
    }
    // 画面
    if (allout) {
      strobe('#fff6e0', 0.45, 260);
      shakeScreen(10, 360);
    } else if (tier) {
      strobe(hurt ? '#ff3040' : '#fff6e0', 0.5 + tier * 0.1, 300 + tier * 40);
      shakeScreen(6 + tier * 4, 420 + tier * 60);
    } else if (hurt) {
      edgeFlash(e.n >= HEAVY_HIT ? 'flash--heavy' : '', 320);
      shakeScreen(Math.min(9, 2 + e.n * 0.3), 200 + Math.min(160, e.n * 8));
    }
    await wait(stop);
    // 余韻: 受けた敵は少しのけぞる (攻撃中の敵には付けない)
    const tpose = poseOf(e.who);
    if (!hurt && tpose && !(ctx.atk && ctx.atk.uid === e.who)) {
      anim(tpose, [{ transform: 'translateY(0) rotate(0deg)' }, { transform: 'translateY(-' + (4 + Math.min(10, e.n * 0.3) + tier * 4) + 'px) rotate(-3deg)', offset: 0.35 }, { transform: 'translateY(0) rotate(0deg)' }], T.recoil);
    }
    if (ctx.atk && ctx.atk.el && e.src === ctx.atk.uid && !moreHitsFrom(events, i, e.src)) poseRest(ctx.atk.el, T.recover);
    await wait(allout ? T.afterHit * 0.6 : T.afterHit + (tier ? 120 : 0));
  }
  /** 「WEAK!」「RESIST」の札。ダメージ数字の少し上に、数字より長く残す */
  function affTag(uid, aff) {
    const el = figOf(uid);
    if (!el) return;
    const p = centerOf(el), r = el.getBoundingClientRect(), weak = aff === 'weak';
    const node = addFx(h('div', { class: 'aff-tag aff-tag--' + aff, style: { left: p.x + 'px', top: Math.max(56, r.top - 30) + 'px' } },
      PXUI.word(weak ? 'WEAK!' : 'RESIST', Object.assign({ scale: weak ? (innerWidth < 600 ? 3 : 4) : 2, bold: weak }, PXUI.TONE[weak ? 'weak' : 'res']))));
    keepIn(node, p.x);
    removeLater(node, anim(node, weak ? [
      { transform: 'translate(-50%, -50%) scale(2.4) rotate(-10deg)', opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(0.9) rotate(-6deg)', opacity: 1, offset: 0.1 },
      { transform: 'translate(-50%, -50%) scale(1.05) rotate(-6deg)', opacity: 1, offset: 0.18 },
      { transform: 'translate(-50%, -60%) scale(1) rotate(-6deg)', opacity: 1, offset: 0.8 },
      { transform: 'translate(-50%, -90%) scale(1) rotate(-6deg)', opacity: 0 }
    ] : [
      { transform: 'translate(-50%, -30%)', opacity: 0 }, { transform: 'translate(-50%, -50%)', opacity: 1, offset: 0.15 },
      { transform: 'translate(-50%, -50%)', opacity: 1, offset: 0.75 }, { transform: 'translate(-50%, -70%)', opacity: 0 }
    ], T.affTag, { easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }), T.affTag);
  }

  // ---------------- 出来事ごとの再生 ----------------
  const HANDLERS = {
    play: async function (e, ctx) {
      const def = G.cardDef({ id: e.id, up: e.up }), view = UI.Combat.view;
      ctx.card = def;
      view.energy = def.xcost ? 0 : Math.max(0, view.energy - Math.max(0, def.cost));
      setEnergy(view.energy);
      const card = UI.$('.hand .card[data-uid="' + e.uid + '"]');
      const tgtEl = e.target != null ? figOf(e.target) : null;
      const to = tgtEl ? centerOf(tgtEl) : { x: innerWidth / 2, y: innerHeight * 0.34 };
      if (!card) { Sfx.playCard(def.el); await wait(T.cardHit); return; }
      const from = centerOf(card), dx = to.x - from.x, dy = to.y - from.y;
      card.style.zIndex = '60';
      if (def.ult) {
        // 奥義: 中央へせり上がって溜め → 一気に放つ
        const mx = innerWidth / 2 - from.x, my = innerHeight * 0.5 - from.y;
        Sfx.play('ultCharge');
        const dim = addFx(h('div', { class: 'ult-dim' }));
        removeLater(dim, anim(dim, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], T.ultRise + T.ultHold + T.ultFly + 200), T.ultRise + T.ultHold + 400);
        banner('奥義', G.cardName({ id: e.id, up: e.up }), 'banner--ult', T.ultRise + T.ultHold + 120);
        anim(card, [{ transform: 'translate(0, 0) scale(1)', filter: 'brightness(1)' },
          { transform: 'translate(' + mx + 'px, ' + my + 'px) scale(1.45)', filter: 'brightness(1.5) drop-shadow(0 0 24px ' + elColor(def.el) + ')' }], T.ultRise, { fill: 'forwards' });
        await wait(T.ultRise);
        anim(card, [{ transform: 'translate(' + mx + 'px, ' + my + 'px) scale(1.45)' }, { transform: 'translate(' + (mx + (Math.random() - 0.5) * 6) + 'px, ' + (my + 3) + 'px) scale(1.5)' }, { transform: 'translate(' + mx + 'px, ' + my + 'px) scale(1.45)' }],
          120, { iterations: Math.ceil(T.ultHold / 120), composite: 'replace' });
        await wait(T.ultHold);
        Sfx.play('ultRelease');
        anim(card, [{ transform: 'translate(' + mx + 'px, ' + my + 'px) scale(1.45)', opacity: 1 }, { transform: 'translate(' + dx + 'px, ' + dy + 'px) scale(0.4)', opacity: 0 }], T.ultFly, { fill: 'forwards', easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)' });
        await wait(T.ultFly);
        strobe(elColor(def.el), 0.45, 260);
        return;
      }
      Sfx.playCard(def.el);
      anim(card, [
        { transform: 'translate(0, 0) scale(1.06)', opacity: 1 },
        { transform: 'translate(' + dx * 0.45 + 'px, ' + (dy * 0.55 - 30) + 'px) scale(1.12)', opacity: 1, offset: 0.5 },
        { transform: 'translate(' + dx + 'px, ' + dy + 'px) scale(0.3)', opacity: 0 }
      ], T.cardFly, { fill: 'forwards', easing: 'cubic-bezier(0.45, 0, 0.8, 0.6)' });
      await wait(T.cardHit);
    },
    hit: async function (e, ctx, events, i) {
      const a = ctx.atk;
      if (a && e.src === a.uid && e.kind === 'atk') {
        if (!a.lunged) { a.lunged = true; Sfx.play('enemyAtk'); lungeTo(a.el, e.who, 1); await wait(T.lunge); }
        else {
          lungeTo(a.el, e.who, 0.35); await wait(T.reLungeBack);
          lungeTo(a.el, e.who, 1); await wait(T.reLunge);
        }
      }
      await impact(e, ctx, events, i);
    },
    block: async function (e) {
      const v = UI.Combat.view.units[e.who], fig = figOf(e.who);
      if (!v || !fig) return;
      if (e.clear) {
        if (v.block <= 0) return;
        v.block = 0; syncUnit(e.who);
        Sfx.play('shatter');
        pop(e.who, [PXUI.icon('ui', 'block', { size: 16, color: '#9cc9ff' }), ' ブロック消滅'], 'pop--note');
        await wait(T.block);
        return;
      }
      v.block += e.n; syncUnit(e.who);
      Sfx.play('block');
      pop(e.who, [numWord('+' + e.n, 'block', 0), PXUI.icon('ui', 'block', { size: 16, color: '#9cc9ff' })], 'pop--block');
      const p = centerOf(fig), sh = addFx(h('div', { class: 'shield-fx', style: { left: p.x + 'px', top: p.y + 'px' } }));
      removeLater(sh, anim(sh, [{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 0.85, offset: 0.35 }, { transform: 'scale(1.4)', opacity: 0 }], 380), 380);
      await wait(T.block);
    },
    st: async function (e) {
      const v = UI.Combat.view.units[e.who], el = unitEl(e.who), d = G.STATUS[e.s];
      if (!v || !el || !d) return;
      if (e.v) v.st[e.s] = e.v; else delete v.st[e.s];
      UI.Combat.setStatuses(el, v.st, e.who === 0 ? ST_OWNER_SELF : v.name, e.s);
      if (e.n === 0 && !e.v) { pop(e.who, [stIcon(e.s), ' ' + d.name + ' 解除'], 'pop--st pop--off'); Sfx.play('exhaust'); await wait(T.stOff); return; }
      Sfx.play(d.kind === 'buff' ? 'buff' : 'debuff');
      pop(e.who, [stIcon(e.s), ' ' + d.name + (e.n > 0 ? ' +' + e.n : e.n < 0 ? ' ' + e.n : '')], 'pop--st pop--' + d.kind);
      await wait(T.st);
    },
    heal: async function (e) {
      const v = UI.Combat.view.units[e.who];
      if (!v) return;
      const c = UI.run.combat, live0 = e.who === 0 && c ? c.p.maxHp : v.maxHp;
      v.maxHp = Math.max(v.maxHp, live0);
      v.hp = Math.min(v.maxHp, v.hp + e.n); syncUnit(e.who);
      if (e.n <= 0) return;
      Sfx.play('heal'); pop(e.who, numWord('+' + e.n, 'heal', e.n), 'pop--heal');
      await wait(T.heal);
    },
    die: async function (e, ctx) {
      const el = unitEl(e.who), v = UI.Combat.view.units[e.who], def = v && G.ENEMIES[v.id], boss = !!(def && def.boss);
      if (ctx.atk && ctx.atk.uid === e.who) ctx.atk = null;
      await wait(T.killStop);
      Sfx.play(boss ? 'bossDie' : 'kill');
      if (!el) return;
      el.classList.add('is-dying');
      const art = UI.$('.enemy-pose', el) || el;
      if (boss) {
        strobe('#fff6e0', 0.75, 620);
        shakeScreen(16, 760);
        anim(art, [{ transform: 'scale(1)', filter: 'brightness(3)', opacity: 1 }, { transform: 'scale(1.08)', filter: 'brightness(4) saturate(0)', opacity: 1, offset: 0.4 }, { transform: 'scale(0.7) translateY(16px)', filter: 'brightness(0.2) grayscale(1)', opacity: 0 }], T.bossDie + 300, { fill: 'forwards' });
        await wait(T.bossDie);
      } else {
        edgeFlash('flash--white', 220);
        anim(art, [{ transform: 'scale(1)', filter: 'brightness(3)', opacity: 1 }, { transform: 'scale(1.06)', filter: 'brightness(2.5)', opacity: 1, offset: 0.25 }, { transform: 'scale(0.8) translateY(12px)', filter: 'brightness(0.4) grayscale(1)', opacity: 0.15 }], T.die + 200, { fill: 'forwards' });
        await wait(T.die);
      }
      el.classList.add('is-dead');
    },
    draw: async function () { Sfx.play('draw'); pulsePile('draw'); await wait(T.draw); },
    shuffle: async function () {
      Sfx.play('shuffle'); pulsePile('discard'); pulsePile('draw');
      anim(UI.$('.pile[data-pile="draw"]'), [{ transform: 'rotate(0)' }, { transform: 'rotate(-8deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(0)' }], T.shuffle);
      await wait(T.shuffle);
    },
    addCard: async function (e) {
      Sfx.play('debuff');
      pulsePile(e.to === 'hand' ? 'draw' : e.to);
      pop(0, '＋「' + (G.CARDS[e.id] ? G.CARDS[e.id].name : e.id) + '」', 'pop--note');
      await wait(T.addCard);
    },
    exhaust: async function () { Sfx.play('exhaust'); pulsePile('exhaust'); await wait(T.exhaust); },
    power: async function () {
      Sfx.play('power');
      const fig = shakeOf(0);
      anim(fig, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], T.power + 80);
      await wait(T.power);
    },
    energy: async function (e) {
      const view = UI.Combat.view;
      view.energy += e.n; setEnergy(view.energy);
      Sfx.play('energy');
      anim(UI.$('.energy'), [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], 260);
      await wait(T.energy);
    },
    enemyMove: async function (e, ctx) {
      await settle(ctx);
      if (ctx.enemies++ > 0) await wait(T.betweenEnemies);
      const el = unitEl(e.who), v = UI.Combat.view.units[e.who], atk = e.k.indexOf('atk') === 0;
      if (!el) return;
      if (v && v.block) { v.block = 0; syncUnit(e.who); }   // 敵のブロックは自分の行動時に消える
      el.classList.add('is-acting'); ctx.actor = el;
      const box = UI.$('.combat .enemies'); if (box) box.classList.add('has-actor');
      const tag = h('div', { class: 'move-name' + (atk ? '' : ' move-name--calm') }, PXUI.label((v ? v.name + 'の' : '') + e.name, { size: 14 }));
      el.appendChild(tag);
      anim(tag, [{ opacity: 0, transform: 'translate(-50%, 6px) scale(0.9)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)' }], 140, { fill: 'backwards' });
      ctx.tag = tag;
      removeLater(tag, null, T.moveTag * 3);
      const p = UI.$('.enemy-pose', el);
      if (atk) {
        // 構え (溜め): 縮んで後ろへ引く
        Sfx.play('windup');
        pose(p, 'translate(0px, -12px) scale(1.1, 0.86) rotate(-6deg)', T.windup, 'cubic-bezier(0.2, 0.8, 0.3, 1)');
        ctx.atk = { uid: e.who, el: p, lunged: false };
        await wait(T.windup);
      } else {
        Sfx.play('enemyBuf');
        if (p) anim(p, [{ transform: REST, filter: 'brightness(1)' }, { transform: 'translate(0px, -6px) scale(1.12, 1.12) rotate(0deg)', filter: 'brightness(1.7)', offset: 0.45 }, { transform: REST, filter: 'brightness(1)' }], T.buffUp);
        ctx.atk = null;
        await wait(T.buffUp * 0.8);
      }
    },
    turn: async function (e, ctx) {
      await settle(ctx);
      if (e.who === 'e') {
        Sfx.play('enemyTurn'); banner('敵のターン', null, 'banner--enemy', T.bannerEnemy);
        await wait(T.bannerEnemyWait);
      } else {
        const me = UI.Combat.view.units[0];
        if (!me.st.permafrost && me.block) { me.block = 0; syncUnit(0); }
        Sfx.play('turnStart'); banner('ターン ' + e.n, e.n >= G.FRENZY_TURN ? '狂乱 — 敵が強くなり続ける' : null, '', T.bannerTurn);
        await wait(T.bannerTurnWait);
      }
    },
    discardHand: async function () {
      Sfx.play('discard'); pulsePile('discard');
      UI.$$('.hand .card').forEach(function (card, i) {
        anim(card, [{ transform: 'translate(0,0)', opacity: 1 }, { transform: 'translate(30vw, 40px) rotate(14deg) scale(0.5)', opacity: 0 }], 240, { fill: 'forwards', delay: i * 14 });
      });
      await wait(T.discardHand);
    },
    relic: async function (e) {
      const r = G.RELICS[e.id];
      Sfx.play('relic'); UI.Hud.flashRelic(e.id);
      if (r) UI.toast(r.name + ' が発動！', Icons.relic(e.id));
      await wait(T.relic);
    },
    over: async function (e, ctx) {
      await settle(ctx);
      if (e.r !== 'win') { await wait(T.lose); return; }
      Sfx.play('win');
      const kind = UI.Combat.view.kind, turn = UI.Combat.view.turn || 1;
      banner(KIND_WIN[kind] || '勝利！', turn <= 2 ? '電光石火の勝利' : WIN_SUB[turn % WIN_SUB.length], 'banner--win', T.win);
      await wait(T.winWait);
    }
  };

  /** 演出を省くとき: 代表的な音だけ鳴らす */
  function soundOnly(events) {
    const seen = {};
    events.forEach(function (e) {
      const name = e.t === 'hit' ? (e.n > 0 ? (tierOf(e) ? 'bigHit' : e.who === 0 ? 'hurt' : e.aff === 'weak' ? 'weak' : 'hit') : 'blocked')
        : e.t === 'die' ? 'kill' : e.t === 'over' && e.r === 'win' ? 'win' : e.t === 'break' ? 'break' : e.t === 'allout' ? 'allout' : e.t === 'oneMore' ? 'oneMore' : null;
      if (name && !seen[name]) { seen[name] = 1; Sfx.play(name); }
    });
  }

  // ---------------- 早送り ----------------
  Fx.fastForward = function () {
    if (!playing || ffw) return;
    ffw = true;
    live.forEach(function (a) { try { a.playbackRate = rate(); } catch (err) { live.delete(a); } });
    if (hint) { hint.classList.add('is-on'); UI.$('span', hint).textContent = '早送り中'; }
  };
  Fx.isPlaying = function () { return playing; };
  function onInput(e) {
    if (!playing) return;
    if (e.type === 'keydown' && (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'Tab')) return;
    Fx.fastForward();
  }
  document.addEventListener('pointerdown', onInput, true);
  document.addEventListener('keydown', onInput, true);

  function showHint() {
    if (!playing || hint) return;
    hint = addFx(h('div', { class: 'ffw-hint' + (ffw ? ' is-on' : '') }, PXUI.word('>>', Object.assign({ scale: 2 }, PXUI.TONE.gold)), h('span', { text: ffw ? '早送り中' : 'タップで早送り' })));
  }

  /** 戦闘中の行動 1 回ぶんの演出を再生する。必ず resolve する (失敗しても入力ロックを残さない) */
  Fx.play = async function (events, action) {
    UI.locked = true;
    document.body.classList.add('is-locked');
    playing = true; ffw = false;
    let hintTimer = null;
    try {
      if (UI.motionOff() || !UI.$('.combat')) { soundOnly(events); return; }
      if (action.t === 'end') hintTimer = setTimeout(showHint, T.ffwHintAfter / (UI.settings.speed || 1));
      const ctx = { atk: null, tag: null, card: null, enemies: 0, dim: null };
      for (let i = 0; i < events.length; i++) {
        const fn = HANDLERS[events[i].t];
        if (fn) await fn(events[i], ctx, events, i);
      }
      await settle(ctx);
      if (Fx.endCinema) Fx.endCinema(ctx);
      await wait(T.tail);
    } catch (err) {
      console.error('演出の再生に失敗', err);
    } finally {
      clearTimeout(hintTimer);
      if (hint) { const n = hint; hint = null; if (n.parentNode) n.parentNode.removeChild(n); }
      playing = false; ffw = false;
      UI.locked = false;
      document.body.classList.remove('is-locked');
    }
  };

  // ---------------- 拡張用 (ui-fx-break.js がカットインを足す) ----------------
  Fx.HANDLERS = HANDLERS;
  Fx.kit = { T: T, wait: wait, anim: anim, addFx: addFx, removeLater: removeLater, strobe: strobe, shake: shake, shakeScreen: shakeScreen,
    edgeFlash: edgeFlash, hitMark: hitMark, banner: banner, pop: pop, figOf: figOf, unitEl: unitEl, poseOf: poseOf, shakeOf: shakeOf,
    centerOf: centerOf, elColor: elColor, keepIn: keepIn, settle: settle, setEnergy: setEnergy, syncUnit: syncUnit, rate: rate };

  /** 戦闘開始の合図 (入力はロックしない) */
  Fx.intro = function (run) {
    const c = run.combat, label = c.kind === 'boss' ? 'ボス戦' : c.kind === 'elite' ? '強敵出現' : '戦闘開始';
    const names = c.enemies.map(function (e) { return G.ENEMIES[e.id].name; }).join('・');
    Sfx.play(c.side === 'ambush' ? 'alert' : 'battleStart');
    if (UI.motionOff()) return;
    // 先制 / 不意打ち: 探索での立ち回りの結果をはっきり見せる (#236 どれくらい良いことをしたか)
    if (c.side === 'pre') { Sfx.play('oneMore'); banner('先制！', '背後を取った！ 敵は全員ブレイク状態', 'banner--pre', 1300, '#fff3b0'); }
    else if (c.side === 'ambush') banner('不意打ち！', '背後を取られた！ このターンのエネルギー-1', 'banner--ambush', 1300, '#ffc0c4');
    else {
      const rule = c.rule && G.BOSS_RULES ? Object.keys(G.BOSS_RULES).map(function (k) { return G.BOSS_RULES[k]; }).filter(function (r) { return r.id === c.rule; })[0] : null;
      banner(label, rule ? '特殊ルール「' + rule.name + '」' + rule.text : names, c.kind === 'battle' ? '' : 'banner--enemy', rule ? 2400 : 900);
    }
    UI.$$('.combat .enemy-pose').forEach(function (p, i) {
      anim(p, [{ transform: 'translateY(-24px) scale(0.85)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], 380, { delay: 80 + i * 90, fill: 'backwards', easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' });
    });
  };
})(globalThis.G);
