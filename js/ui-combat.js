/* ui-combat.js — 戦闘画面の描画。背景・敵 (ドット絵)・弱点欄・シールド・予告・コンボ・乱舞・味方の窓・手札・カードの拡大プレビュー。
   入力は ui-input.js、演出は ui-fx.js / ui-cutin.js。ここは「現在の run.combat を正しく描く」ことと、
   演出から呼ばれる部分更新 (コンボ・シールド・弱点・ブレイク) を担う。 */
(function (G) {
  'use strict';
  const UI = G.UI, h = UI.h, Sfx = G.Sfx, PXUI = G.PXUI;
  const Combat = UI.Combat = {
    view: null,       // 演出中に書き換える表示用の値 {units:{uid:{hp,maxHp,block,st,sh,shMax,broken}}, energy, combo}
    prevHand: []      // 直前の描画時の手札 uid (新しく来たカードだけ登場アニメを付ける)
  };
  const CARD_MIN = 80, CARD_MAX = 150, CARD_VH = 0.2, MIN_STEP = 42, MINI_BELOW = 104, ROW_OFFSET = 0.5, HAND_PAD = 16;
  const FAN_DEG = 1.3, FAN_DEG_MAX = 5, FAN_DROP = 14, FAN_INSET = 6;
  const PREVIEW_W = { phone: 140, aim: 116, tablet: 180, side: 206 }, TABLET_AT = 600, SIDE_AT = 900, FRENZY_WARN = 3;
  const AFF_ORDER = ['fire', 'ice', 'storm', 'shadow', 'n'];
  const SPRITE = { normal: 48, boss: 64 };
  const INTENT = {
    atk: { ico: 'atk', cls: 'atk', col: '#ff6b6b' }, atkdeb: { ico: 'atk', cls: 'atk', col: '#ff6b6b', extra: 'deb' }, atkblk: { ico: 'atk', cls: 'atk', col: '#ff6b6b' },
    blk: { ico: 'block', cls: 'blk', col: '#9cc9ff' }, buf: { ico: 'buf', cls: 'buf', col: '#5fd68a' }, deb: { ico: 'deb', cls: 'deb', col: '#f29bd0' },
    spec: { ico: 'spec', cls: 'spec', col: '#f2c14e' }
  };
  const KIND_LABEL = { elite: '強敵', boss: 'ボス' };
  const COMBO_TONE = [[20, 'red'], [12, 'brk'], [6, 'gold'], [0, 'white']];

  // ---------------- 部品 ----------------
  function ratio(hp, maxHp) { return maxHp > 0 ? UI.clamp(hp / maxHp, 0, 1) : 0; }
  function pxIcon(kind, key, size, color) { return PXUI.icon(kind, key, { size: size || 16, color: color }); }
  Combat.pxIcon = pxIcon;

  function hpBar(u) {
    const r = ratio(u.hp, u.maxHp);
    return h('div', { class: 'unit-hp' },
      h('div', { class: 'bar' + (u.block > 0 ? ' has-block' : ''), role: 'img', 'aria-label': 'HP ' + u.hp + ' / ' + u.maxHp + (u.block ? '、ブロック ' + u.block : '') },
        h('div', { class: 'bar-ghost', style: { transform: 'scaleX(' + r + ')' } }),
        h('div', { class: 'bar-fill', style: { transform: 'scaleX(' + r + ')' } }),
        h('div', { class: 'bar-text num', text: u.hp + '/' + u.maxHp })),
      h('span', { class: 'block-badge num', 'data-n': String(u.block) }, pxIcon('ui', 'block', 16, '#9cc9ff'), h('span', { class: 'block-num', text: String(u.block) })));
  }

  function statusChips(st) {
    return Object.keys(st).filter(function (k) { return G.STATUS[k]; }).map(function (k) {
      const d = G.STATUS[k];
      return h('span', { class: 'st st--' + d.kind, 'data-st': k }, pxIcon('status', k, 16), h('span', { class: 'num', text: String(st[k]) }));
    });
  }
  function statusBtn(st, owner) {
    const keys = Object.keys(st).filter(function (k) { return G.STATUS[k]; });
    return h('button', {
      type: 'button', class: 'statuses' + (keys.length ? '' : ' is-empty'), tabindex: keys.length ? null : '-1',
      'aria-label': owner + 'の状態：' + (keys.length ? keys.map(function (k) { return G.STATUS[k].name + st[k]; }).join('、') : 'なし'),
      'data-tip-title': keys.length ? owner + 'の状態' : null, 'data-tip': keys.length ? UI.statusTip(st) : null
    }, statusChips(st));
  }
  /** 演出中に状態アイコン列だけを差し替える */
  Combat.setStatuses = function (unitEl, st, owner, popKey) {
    const old = UI.$('.statuses', unitEl);
    if (!old) return;
    const neu = statusBtn(st, owner);
    old.parentNode.replaceChild(neu, old);
    const chip = popKey ? UI.$('[data-st="' + popKey + '"]', neu) : null;
    if (chip) chip.classList.add('is-pop');
  };

  // ---------------- 予告 ----------------
  function stunChip() {
    return h('button', { type: 'button', class: 'intent intent--stun', 'aria-label': '次の行動　ブレイク中（行動できない）',
      'data-tip-title': 'ブレイク中', 'data-tip': '次の敵のターンは行動できない。カード攻撃のダメージ×' + G.COMBAT_PARAMS.BREAK_MUL + '。立ち直るとシールドが全快する。' },
    PXUI.jp('ブレイク中', { size: 14, color: '#ffb14a' }));
  }
  function intentBtn(c, e) {
    const it = G.intent(c, e);
    if (it.k === 'stun') return stunChip();
    const info = INTENT[it.k] || INTENT.spec;
    const main = it.dmg || it.times ? it.dmg + (it.times > 1 ? 'x' + it.times : '') : it.block ? String(it.block) : '';
    return h('button', {
      type: 'button', class: 'intent intent--' + info.cls, 'aria-label': '次の行動　' + G.intentText(c, e),
      'data-tip-title': '次の行動', 'data-tip': G.intentText(c, e)
    },
      pxIcon('ui', info.ico, 16, info.col),
      main ? PXUI.word(main, Object.assign({ scale: 2, bold: true }, info.cls === 'atk' ? PXUI.TONE.red : info.cls === 'blk' ? PXUI.TONE.block : PXUI.TONE.white)) : null,
      (it.dmg || it.times) && it.block ? h('span', { class: 'sub' }, pxIcon('ui', 'block', 14, '#9cc9ff'), PXUI.word(String(it.block), Object.assign({ scale: 1 }, PXUI.TONE.block))) : null,
      info.extra ? pxIcon('ui', info.extra, 14, '#f29bd0') : null,
      !main ? h('span', { class: 'sr-only', text: it.name }) : null);
  }
  /** ブレイクの開始 / 立ち直りで予告と姿勢を切り替える (演出用) */
  Combat.setBroken = function (uid, on) {
    const el = UI.$('.combat .enemy[data-uid="' + uid + '"]'), run = UI.run;
    if (!el) return;
    el.classList.toggle('is-broken', !!on);
    const old = UI.$('.intent', el);
    if (old && on) old.parentNode.replaceChild(stunChip(), old);
    else if (old && !on && run && run.combat) {
      const e = G.findEnemy(run.combat, uid);
      if (e && e.hp > 0 && e.move) old.parentNode.replaceChild(intentBtn(run.combat, Object.assign({}, e, { broken: 0 })), old);
    }
    const v = Combat.view && Combat.view.units[uid];
    if (v) v.broken = on ? 1 : 0;
  };

  // ---------------- シールド・弱点 ----------------
  function pipsEl(sh, max) {
    if (!max) return h('div', { class: 'pips is-none' });
    const box = h('div', { class: 'pips', role: 'img', 'aria-label': 'シールド ' + sh + ' / ' + max, 'data-tip-title': 'シールド ' + sh + '/' + max, 'data-tip': '弱点の属性で攻撃すると1つ削れる。0になるとブレイク。' });
    for (let i = 0; i < max; i++) box.appendChild(PXUI.pip(i < sh, 2));
    return box;
  }
  /** シールドの目盛りを n 個に (減った分の目盛りは割れる演出用に is-crack を付ける) */
  Combat.setPips = function (uid, n, max) {
    const el = UI.$('.combat .enemy[data-uid="' + uid + '"] .pips');
    if (!el) return null;
    const pips = UI.$$('.pip', el);
    let cracked = null;
    pips.forEach(function (p, i) {
      const full = i < n;
      if (p.classList.contains('is-full') === full) return;
      const neu = PXUI.pip(full, 2);
      if (!full) { neu.classList.add('is-crack'); cracked = neu; }
      p.parentNode.replaceChild(neu, p);
    });
    el.setAttribute('aria-label', 'シールド ' + n + ' / ' + max);
    const v = Combat.view && Combat.view.units[uid];
    if (v) v.sh = n;
    return cracked;
  };

  function affSlot(el, aff) {
    const name = G.ELEMENTS[el].name;
    if (!aff) return h('span', { class: 'aff aff--unknown', 'data-el': el, 'aria-label': name + '：未判明' }, PXUI.word('?', Object.assign({ scale: 1, outline: null }, PXUI.TONE.res)));
    return h('span', { class: 'aff aff--' + aff, 'data-el': el, 'aria-label': name + '：' + (aff === 'weak' ? '弱点' : '耐性') }, pxIcon('element', el, 14));
  }
  function affOf(c, e, el) {
    const k = c.known[e.id] || [];
    return k.indexOf(el) >= 0 ? G.affinity(e, el) : null;
  }
  function affTip(c, e) {
    const k = c.known[e.id] || [], weak = [], res = [], unk = [];
    AFF_ORDER.forEach(function (el) {
      const a = k.indexOf(el) >= 0 ? G.affinity(e, el) : null;
      (a === 'weak' ? weak : a === 'res' ? res : unk).push(G.ELEMENTS[el].name);
    });
    return '弱点：' + (weak.join('・') || '―') + '\n耐性：' + (res.join('・') || '―') + (unk.length ? '\n未判明：' + unk.join('・') : '') +
      '\n弱点はダメージ×' + G.COMBAT_PARAMS.WEAK_MUL + '、耐性は×' + G.COMBAT_PARAMS.RES_MUL + '。当てた属性の相性は記録される。';
  }
  function affRow(c, e) {
    return h('button', { type: 'button', class: 'aff-row', 'aria-label': '相性　' + affTip(c, e).split('\n').slice(0, 3).join('、'), 'data-tip-title': '属性の相性', 'data-tip': affTip(c, e) },
      AFF_ORDER.map(function (el) { return affSlot(el, affOf(c, e, el)); }));
  }
  /** 判明した相性を表示に反映 (同じ種類の敵すべて) */
  Combat.revealAff = function (enemyId, el, aff) {
    let slot = null;
    UI.$$('.combat .enemy').forEach(function (node) {
      const uid = Number(node.getAttribute('data-uid')), v = Combat.view && Combat.view.units[uid];
      if (!v || v.id !== enemyId) return;
      const old = UI.$('.aff[data-el="' + el + '"]', node);
      if (!old) return;
      const neu = affSlot(el, aff);
      neu.classList.add('is-new');
      old.parentNode.replaceChild(neu, old);
      if (!slot) slot = neu;
    });
    return slot;
  };

  // ---------------- 敵 ----------------
  function enemyEl(c, e) {
    const d = G.ENEMIES[e.id], dead = e.hp <= 0;
    const rank = d.boss ? 'boss' : d.elite ? 'elite' : '';
    const size = d.boss ? SPRITE.boss : SPRITE.normal;
    return h('div', { class: 'enemy unit' + (rank ? ' is-' + rank : '') + (dead ? ' is-dead' : '') + (e.broken && !dead ? ' is-broken' : ''), 'data-uid': e.uid, 'data-id': e.id },
      dead || !e.move ? h('span', { class: 'intent is-blank' }) : intentBtn(c, e),
      h('button', { type: 'button', class: 'enemy-fig', disabled: dead, 'data-enemy': e.uid,
        'aria-label': d.name + '　HP ' + e.hp + ' / ' + e.maxHp + (e.block ? '　ブロック ' + e.block : '') + (e.broken ? '　ブレイク中' : ''),
        onclick: function (ev) { ev.stopPropagation(); UI.Input.clickEnemy(e.uid); } },
        h('span', { class: 'enemy-pose' }, h('span', { class: 'enemy-shake' }, h('span', { class: 'enemy-bob' }, PXUI.enemy(e.id, size, 1)))),
        h('span', { class: 'dizzy', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
        rank ? h('span', { class: 'enemy-rank', text: KIND_LABEL[rank] }) : null),
      h('div', { class: 'enemy-plate' },
        h('div', { class: 'enemy-name' }, PXUI.label(d.name, { size: 14 })),
        hpBar(e),
        h('div', { class: 'enemy-meta' }, pipsEl(e.sh, e.shMax), affRow(c, e)),
        statusBtn(e.st, d.name)));
  }

  function playerEl(run, c) {
    return h('div', { class: 'player unit', 'data-uid': '0' },
      h('div', { class: 'avatar', 'aria-hidden': 'true' }, PXUI.hero(run.element, { scale: 3 })),
      h('div', { class: 'player-label' }, PXUI.label(G.ELEMENTS[run.element].name + 'の探索者', { size: 14 })),
      hpBar(c.p),
      statusBtn(c.p.st, 'あなた'));
  }

  function pileBtn(key, label, icon, list, note) {
    return h('button', { type: 'button', class: 'pile', 'data-pile': key, 'aria-label': label + ' ' + list.length + '枚。中身を見る',
      onclick: function (ev) { ev.stopPropagation(); Sfx.play('click'); UI.Card.showList(label, list, note); } },
      h('span', { class: 'pile-label' }, h('span', { class: 'pile-ico' }, pxIcon('ui', icon, 16, '#c9c6d8')), label), h('b', { class: 'num', text: String(list.length) }));
  }

  function controlsEl(c) {
    const anyPlayable = c.hand.some(function (_, i) { return G.canPlay(c, i); });
    return h('div', { class: 'controls' },
      h('div', { class: 'energy' + (c.energy <= 0 ? ' is-empty' : ''), role: 'img', 'aria-label': 'エネルギー ' + c.energy, 'data-tip-title': 'エネルギー', 'data-tip': 'カードを使うのに必要。毎ターン回復する。ブレイクさせると「もう1回」で+1。' },
        h('span', { class: 'num', id: 'energy-num', text: String(c.energy) })),
      h('div', { class: 'piles' },
        pileBtn('draw', '山札', 'draw', c.draw, '引く順番は分からないよう並べ替えて表示しています。'),
        pileBtn('discard', '捨て札', 'discard', c.discard),
        pileBtn('exhaust', '使い切り', 'exhaust', c.exhaust)),
      h('button', { type: 'button', class: 'btn end-turn' + (anyPlayable ? '' : ' is-ready'), 'data-act': 'end-turn',
        'aria-label': 'ターン終了' + (anyPlayable ? '' : '（使えるカードはありません）'),
        onclick: function (ev) { ev.stopPropagation(); UI.Input.endTurn(); } },
        PXUI.label('ターン終了', { size: 14 }), h('kbd', { 'aria-hidden': 'true', text: 'E' })));
  }

  function turnInfo(c) {
    return h('div', { class: 'turn-info' },
      h('span', { class: 'turn-chip' }, PXUI.word('TURN ' + c.turn, Object.assign({ scale: 1 }, PXUI.TONE.white))),
      KIND_LABEL[c.kind] ? h('span', { class: 'kind-chip' }, PXUI.label(KIND_LABEL[c.kind] + '戦', { size: 14, color: '#f2c14e' })) : null,
      c.ley ? h('span', { class: 'kind-chip ley-chip', 'data-tip-title': '地脈', 'data-tip': G.ELEMENTS[c.ley].name + '属性の地脈の上で戦っている。' + G.ELEMENTS[c.ley].name + 'のカード攻撃×1.25。' },
        PXUI.label('地脈:' + G.ELEMENTS[c.ley].name, { size: 14, color: PXUI.EL[c.ley] || '#fff' })) : null);
  }
  function frenzyLeft(c) { return G.FRENZY_TURN - c.turn; }
  function frenzyEl(c) {
    const left = frenzyLeft(c);
    if (left > FRENZY_WARN) return null;
    return h('div', { class: 'frenzy-wrap' }, left <= 0
      ? h('span', { class: 'frenzy is-on', role: 'status' }, pxIcon('ui', 'warn', 16, '#ffd84a'), ' 狂乱！ 敵が毎ターン強くなる')
      : h('span', { class: 'frenzy' }, pxIcon('ui', 'warn', 16, '#ffd84a'), ' 狂乱まであと ' + left + ' ターン'));
  }

  // ---------------- コンボ・乱舞 ----------------
  function comboTone(n) { for (let i = 0; i < COMBO_TONE.length; i++) if (n >= COMBO_TONE[i][0]) return PXUI.TONE[COMBO_TONE[i][1]]; return PXUI.TONE.white; }
  function comboInner(n, mul) {
    const capped = mul >= 1 + G.COMBAT_PARAMS.COMBO_STEP * G.COMBAT_PARAMS.COMBO_CAP - 1e-9;
    return [
      h('span', { class: 'combo-n' }, PXUI.word(String(n), Object.assign({ scale: n >= 20 ? 5 : 4, bold: true }, comboTone(n))), PXUI.word('HIT', Object.assign({ scale: 2, bold: true }, PXUI.TONE.white))),
      h('span', { class: 'combo-mul' }, PXUI.word('x' + mul.toFixed(2), Object.assign({ scale: 2, bold: true }, PXUI.TONE.gold)), capped ? PXUI.word('MAX', Object.assign({ scale: 2, bold: true }, PXUI.TONE.red)) : null)
    ];
  }
  function comboEl(c) {
    const box = h('div', { class: 'combo' + (c.combo > 0 ? ' is-on' : ''), role: 'status', 'aria-live': 'off',
      'aria-label': c.combo > 0 ? c.combo + 'コンボ　倍率' + G.comboMul(c.combo).toFixed(2) : 'コンボなし',
      'data-tip-title': 'コンボ', 'data-tip': 'カード攻撃が当たるたびに+1 (弱点は+2、30以上の大ダメージで更に+1)。カードで伸ばすこともできる。倍率は1コンボにつき+' + Math.round(G.COMBAT_PARAMS.COMBO_STEP * 100) + '%（最大×' + (1 + G.COMBAT_PARAMS.COMBO_STEP * G.COMBAT_PARAMS.COMBO_CAP).toFixed(1) + '）。ターン開始で0に戻る。' });
    if (c.combo > 0) comboInner(c.combo, G.comboMul(c.combo)).forEach(function (n) { box.appendChild(n); });
    return box;
  }
  /** 演出中にコンボ表示を更新する。戻り値はコンボの箱 (脈打たせる用) */
  Combat.setCombo = function (n, mul) {
    const box = UI.$('.combat .combo');
    if (!box) return null;
    UI.clear(box);
    box.classList.toggle('is-on', n > 0);
    box.setAttribute('aria-label', n > 0 ? n + 'コンボ　倍率' + mul.toFixed(2) : 'コンボなし');
    if (n > 0) comboInner(n, mul).forEach(function (x) { box.appendChild(x); });
    if (Combat.view) Combat.view.combo = n;
    return box;
  };

  function alloutBtn(c) {
    if (!G.canAllOut(c)) return null;
    const pv = G.allOutPreview(c), top = Math.max.apply(null, pv.each.map(function (x) { return x.n; }));
    return h('button', { type: 'button', class: 'allout-btn' + (pv.finish ? ' is-finish' : ''), 'data-act': 'allout',
      'aria-label': (pv.finish ? 'フィニッシュ乱舞' : '乱舞') + '　最大' + top + 'ダメージ（Q キー）',
      onclick: function (ev) { ev.stopPropagation(); UI.hideTip(); Combat.tryAllOut(); } },
      h('span', { class: 'allout-glow', 'aria-hidden': 'true' }),
      h('span', { class: 'allout-dmg' },
        PXUI.label(pv.finish ? 'フィニッシュ' : '乱舞', { size: 14, color: '#fff3b0' }),
        PXUI.word(String(top), Object.assign({ scale: 2, bold: true }, PXUI.TONE.white))),
      h('kbd', { 'aria-hidden': 'true', text: 'Q' }));
  }
  /** 乱舞を試みる (ボタン・Q キー共通)。実行したら true */
  Combat.tryAllOut = function () {
    const run = UI.run;
    if (!run || UI.view !== 'game' || run.phase !== 'combat' || UI.locked || UI.modalOpen()) return false;
    if (!G.canAllOut(run.combat)) return false;
    UI.Input.reset(); Combat.hidePreview();
    return UI.act({ t: 'allout' });
  };

  function handEl(c) {
    const prev = Combat.prevHand;
    let fresh = 0;
    const cards = c.hand.map(function (inst, i) {
      const isNew = prev.indexOf(inst.uid) < 0;
      const el = UI.Card.el(inst, {
        cls: (G.canPlay(c, i) ? '' : 'is-unplayable') + (isNew ? ' is-new' : ''), cost: G.cardCost(inst),
        attrs: { 'data-i': i, 'data-key': i < 9 ? String(i + 1) : i === 9 ? '0' : '', style: isNew ? { '--i': String(fresh) } : null },
        onClick: function (ev) { ev.stopPropagation(); UI.Input.clickCard(inst.uid); }
      });
      if (isNew) fresh++;
      // ホバーでの拡大は、定位置 (左欄の上) に出せる広い画面だけ。狭い画面は選択時のみ
      el.addEventListener('mouseenter', function () { if (!UI.Input.sel && innerWidth >= SIDE_AT) Combat.showPreview(el, inst, null); });
      el.addEventListener('mouseleave', function () { if (!UI.Input.sel) Combat.hidePreview(); });
      return el;
    });
    Combat.prevHand = c.hand.map(function (x) { return x.uid; });
    return h('div', { class: 'hand', role: 'group', 'aria-label': '手札 ' + c.hand.length + '枚' }, cards);
  }

  // ---------------- 手札の配置 ----------------
  /** 幅に応じて重ねる。1 枚あたりの見える幅が MIN_STEP を割るなら 2 段にする */
  Combat.layoutHand = function () {
    const hand = UI.$('.hand');
    if (!hand) return;
    const cards = UI.$$('.card', hand), n = cards.length, W = hand.clientWidth - FAN_INSET * 2;
    const cw = Math.round(UI.clamp(Math.min(W / 4.3, innerHeight * CARD_VH), CARD_MIN, CARD_MAX)), ch = cw * 1.4;
    const rows = n > 1 && (W - cw) / (n - 1) < MIN_STEP ? 2 : 1;
    const per = Math.ceil(n / rows), rowOff = Math.round(ch * ROW_OFFSET);
    hand.style.height = Math.round(ch + (rows - 1) * rowOff + HAND_PAD + (rows === 1 ? FAN_DROP : 0)) + 'px';
    cards.forEach(function (el, i) {
      const r = Math.floor(i / per), k = i - r * per, m = r === rows - 1 ? n - r * per : per;
      const step = m > 1 ? Math.min(cw * 0.94, (W - cw) / (m - 1)) : 0;
      const x0 = (W - (cw + step * (m - 1))) / 2, mid = (m - 1) / 2, fan = rows === 1 && m > 1;
      const deg = fan ? Math.min(FAN_DEG, FAN_DEG_MAX / Math.max(1, mid)) * (k - mid) : 0;
      el.style.setProperty('--cw', cw + 'px');
      el.style.setProperty('--rot', deg + 'deg');
      el.style.left = Math.round(FAN_INSET + x0 + k * step) + 'px';
      el.style.top = Math.round(HAND_PAD + r * rowOff + (fan && mid > 0 ? Math.pow(Math.abs(k - mid) / mid, 2) * FAN_DROP * 0.6 : 0)) + 'px';
      el.style.zIndex = String(i + 1);
      el.classList.toggle('card--mini', cw < MINI_BELOW);
    });
  };

  // ---------------- 拡大プレビュー ----------------
  /** action: null (眺めるだけ) / {hint, bad?} / {use: fn} */
  Combat.showPreview = function (cardEl, inst, action) {
    const box = UI.$('#card-preview'), hand = UI.$('.hand'), panel = UI.$('.combat .player');
    if (!box || !hand) return;
    const side = innerWidth >= SIDE_AT, phone = innerWidth < TABLET_AT, aiming = !!(action && action.hint && !action.bad);
    // スマホで敵を選ぶ間は、敵を隠しにくいよう一回り小さくする
    const cw = side ? PREVIEW_W.side : !phone ? PREVIEW_W.tablet : aiming ? PREVIEW_W.aim : PREVIEW_W.phone;
    const big = UI.Card.el(inst);
    big.style.setProperty('--cw', cw + 'px');
    const kws = UI.Card.keywords(inst);
    let actionEl = null;
    if (action && action.use) {
      actionEl = h('div', { class: 'preview-action' }, h('button', { type: 'button', class: 'btn btn--primary', 'data-act': 'use-card',
        onclick: function (ev) { ev.stopPropagation(); action.use(); } }, '使う'));
    } else if (action && action.hint) {
      actionEl = h('div', { class: 'preview-action' }, h('div', { class: 'preview-hint' + (action.bad ? ' is-bad' : ''), text: action.hint }));
    }
    UI.clear(box);
    // 狭い画面で「敵を選ぶ」ときは、敵を隠さないよう案内をカードに重ねて背を低くする
    box.className = (side ? 'is-side' : '') + (!side && action && action.hint ? ' is-over' : '');
    box.appendChild(h('div', { class: 'preview-col' }, big, actionEl));
    if (kws.length) box.appendChild(h('div', { class: 'preview-kw' }, kws.map(function (k) { return h('div', null, h('b', { text: k[0] + '　' }), k[1]); })));
    box.hidden = false;
    const bw = box.offsetWidth, bh = box.offsetHeight, top = UI.$('#hud').getBoundingClientRect().bottom + 4;
    let x, y;
    if (side && panel) {
      // 広い画面: 左のプレイヤー欄の上 (敵にも手札にも重ならない定位置)
      const pr = panel.getBoundingClientRect();
      x = pr.left + (pr.width - bw) / 2; y = pr.top - bh - 8;
    } else {
      const r = cardEl.getBoundingClientRect(), hr = hand.getBoundingClientRect();
      const end = UI.$('.end-turn'), maxX = end ? end.getBoundingClientRect().left - 6 - bw : -1;
      x = r.left + r.width / 2 - bw / 2; y = hr.top - bh - 4;
      if (maxX >= 6) x = Math.min(x, maxX);   // 「ターン終了」を隠さない
    }
    box.style.left = Math.round(UI.clamp(x, 6, Math.max(6, innerWidth - bw - 6))) + 'px';
    box.style.top = Math.round(Math.max(top, y)) + 'px';
  };
  Combat.hidePreview = function () {
    const box = UI.$('#card-preview');
    if (box && !box.hidden) { box.hidden = true; UI.clear(box); }
  };

  // ---------------- 画面 ----------------
  function snapshot(c) {
    const units = { 0: { hp: c.p.hp, maxHp: c.p.maxHp, block: c.p.block, st: Object.assign({}, c.p.st), name: 'あなた' } };
    c.enemies.forEach(function (e) {
      units[e.uid] = { hp: e.hp, maxHp: e.maxHp, block: e.block, st: Object.assign({}, e.st), name: G.ENEMIES[e.id].name, id: e.id, sh: e.sh, shMax: e.shMax, broken: e.broken };
    });
    return { units: units, energy: c.energy, kind: c.kind, turn: c.turn, combo: c.combo, side: c.side };
  }

  UI.screens.combat = function (main, run) {
    const c = run.combat;
    Combat.view = snapshot(c);
    UI.Input.reset();
    if (G.Bgm) G.Bgm.play(c.kind === 'boss' ? 'boss' : 'battle');
    main.appendChild(h('section', { class: 'combat kind-' + c.kind + (frenzyLeft(c) <= FRENZY_WARN ? ' has-frenzy' : ''), 'aria-label': '戦闘',
      onclick: function () { UI.Input.deselect(); } },
      h('div', { class: 'stage', style: { 'background-image': 'url(' + PXUI.backdrop(run.act) + ')' } },
        h('div', { class: 'enemies' }, c.enemies.map(function (e) { return enemyEl(c, e); })),
        comboEl(c), alloutBtn(c)),
      turnInfo(c), frenzyEl(c),
      playerEl(run, c),
      controlsEl(c),
      handEl(c)));
    Combat.layoutHand();
  };

  globalThis.addEventListener('resize', function () {
    if (UI.run && UI.view === 'game' && UI.run.phase === 'combat') { Combat.layoutHand(); UI.Input.refresh(); }
  });
  // Q キーで乱舞 (探索側の入力からも Combat.tryAllOut が呼ばれる。二重に呼ばれても 2 回目は何もしない)
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'q' || e.key === 'Q') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const t = e.target;
      if (t instanceof Element && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (Combat.tryAllOut()) e.preventDefault();
    }
  });
})(globalThis.G);
